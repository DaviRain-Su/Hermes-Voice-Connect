import { WebSocketServer, WebSocket } from "ws";
import { IncomingMessage, Server } from "http";
import net from "net";
import { logger } from "./logger";

interface HermesConnection {
  browserWs: WebSocket;
  hermesWs: WebSocket | null;
  hermesUrl: string;
  state: "connecting" | "connected" | "disconnected";
}

const connections = new Map<WebSocket, HermesConnection>();

function connectToHermes(conn: HermesConnection): void {
  const { hermesUrl, browserWs } = conn;

  logger.info({ hermesUrl }, "Connecting to Hermes Agent WebSocket");

  let hermesWs: WebSocket;
  try {
    hermesWs = new WebSocket(hermesUrl);
  } catch (err) {
    logger.error({ err, hermesUrl }, "Failed to create Hermes WebSocket");
    if (browserWs.readyState === WebSocket.OPEN) {
      browserWs.send(
        JSON.stringify({ type: "error", message: "Failed to connect to Hermes Agent: invalid URL" }),
      );
      browserWs.close(1011, "Hermes connection failed");
    }
    return;
  }

  conn.hermesWs = hermesWs;

  hermesWs.on("open", () => {
    conn.state = "connected";
    logger.info({ hermesUrl }, "Connected to Hermes Agent");
    if (browserWs.readyState === WebSocket.OPEN) {
      browserWs.send(JSON.stringify({ type: "hermes_connected" }));
    }
  });

  hermesWs.on("message", (data, isBinary) => {
    if (browserWs.readyState === WebSocket.OPEN) {
      browserWs.send(data, { binary: isBinary });
    }
  });

  hermesWs.on("close", (code, reason) => {
    logger.info({ code, reason: reason.toString() }, "Hermes Agent disconnected");
    conn.state = "disconnected";
    conn.hermesWs = null;
    if (browserWs.readyState === WebSocket.OPEN) {
      browserWs.send(JSON.stringify({ type: "hermes_disconnected", code, reason: reason.toString() }));
    }
  });

  hermesWs.on("error", (err) => {
    logger.error({ err, hermesUrl }, "Hermes Agent WebSocket error");
    conn.state = "disconnected";
    conn.hermesWs = null;
    if (browserWs.readyState === WebSocket.OPEN) {
      browserWs.send(
        JSON.stringify({
          type: "error",
          message: `Cannot reach Hermes Agent at ${hermesUrl}. Make sure it is running locally.`,
        }),
      );
    }
  });
}

export function setupVoiceWss(server: Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req: IncomingMessage, socket: net.Socket, head: Buffer) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    if (url.pathname !== "/ws/voice") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (browserWs: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    const hermesUrl = url.searchParams.get("hermesUrl");

    logger.info({ hermesUrl }, "Browser connected to voice proxy");

    if (!hermesUrl) {
      browserWs.send(
        JSON.stringify({ type: "error", message: "Missing hermesUrl query parameter" }),
      );
      browserWs.close(1008, "Missing hermesUrl");
      return;
    }

    const conn: HermesConnection = {
      browserWs,
      hermesWs: null,
      hermesUrl,
      state: "connecting",
    };

    connections.set(browserWs, conn);
    connectToHermes(conn);

    browserWs.on("message", (data, isBinary) => {
      const { hermesWs, state } = conn;
      if (state === "connected" && hermesWs && hermesWs.readyState === WebSocket.OPEN) {
        hermesWs.send(data, { binary: isBinary });
      } else {
        logger.warn({ state }, "Message received but Hermes not connected, dropping");
      }
    });

    browserWs.on("close", (code, reason) => {
      logger.info({ code, reason: reason.toString() }, "Browser disconnected from voice proxy");
      const { hermesWs } = conn;
      if (hermesWs && hermesWs.readyState === WebSocket.OPEN) {
        hermesWs.close();
      }
      connections.delete(browserWs);
    });

    browserWs.on("error", (err) => {
      logger.error({ err }, "Browser WebSocket error");
      const { hermesWs } = conn;
      if (hermesWs && hermesWs.readyState === WebSocket.OPEN) {
        hermesWs.close();
      }
      connections.delete(browserWs);
    });
  });

  logger.info("Voice WebSocket proxy server ready at /ws/voice");
}
