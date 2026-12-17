import express from "express";
import http from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.get("/health", (_req, res) => res.json({ ok: true, app: "FlashTransfer" }));

// Serve the built web app and its assets from the same origin as signaling.
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, "../client/dist");
app.use(express.static(clientDist));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/socket.io/")) return next();
  res.sendFile(path.join(clientDist, "index.html"), (err) => {
    if (err) next();
  });
});

io.on("connection", (socket) => {
  socket.on("join-room", (rawCode) => {
    const code = String(rawCode || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 8);
    if (code.length < 4) return socket.emit("room-error", "Code invalide.");
    const room = `ft-${code}`;
    const clients = io.sockets.adapter.rooms.get(room);
    if (clients && clients.size >= 2) return socket.emit("room-error", "Cette salle est déjà pleine.");
    socket.join(room);
    socket.data.room = room;
    socket.emit("joined", { code });
    socket.to(room).emit("peer-ready");
  });

  socket.on("signal", (payload) => {
    if (!socket.data.room || !payload || typeof payload !== "object") return;
    socket.to(socket.data.room).emit("signal", payload);
  });

  socket.on("disconnect", () => {
    if (socket.data.room) socket.to(socket.data.room).emit("peer-left");
  });
});

const port = Number(process.env.PORT || 3001);
server.listen(port, "0.0.0.0", () => console.log(`FlashTransfer listening on :${port}`));
