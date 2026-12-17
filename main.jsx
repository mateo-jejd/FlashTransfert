import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Check, Copy, File,
  FileImage, FileText, Film, Laptop, Link2, LoaderCircle, MonitorSmartphone,
  QrCode, Send, ShieldCheck, Smartphone, Upload, Wifi, X, Zap
} from "lucide-react";
import "./style.css";

const SIGNAL_URL = import.meta.env.VITE_SIGNAL_URL || (
  window.location.hostname === "localhost" ? "http://localhost:3001" : window.location.origin
);

function makeCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}
function formatBytes(n = 0) {
  if (n < 1024) return `${n} o`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} Ko`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} Mo`;
  return `${(n / 1024 ** 3).toFixed(2)} Go`;
}
function fileIcon(file) {
  if (file?.type?.startsWith("image/")) return <FileImage />;
  if (file?.type?.startsWith("video/")) return <Film />;
  if (file?.type?.includes("pdf") || file?.type?.startsWith("text/")) return <FileText />;
  return <File />;
}

function App() {
  const [mode, setMode] = useState("send");
  const [code, setCode] = useState(makeCode());
  const [typedCode, setTypedCode] = useState("");
  const [status, setStatus] = useState("idle");
  const [message, setMessage] = useState("Prêt à transférer");
  const [files, setFiles] = useState([]);
  const [progress, setProgress] = useState(0);
  const [received, setReceived] = useState([]);
  const [peerConnected, setPeerConnected] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const channelRef = useRef(null);
  const incomingRef = useRef(null);
  const fileInput = useRef(null);
  const codeRef = useRef(code);

  useEffect(() => { codeRef.current = code; }, [code]);

  function cleanup() {
    try { channelRef.current?.close(); } catch {}
    try { pcRef.current?.close(); } catch {}
    try { socketRef.current?.disconnect(); } catch {}
    channelRef.current = null; pcRef.current = null; socketRef.current = null;
    setPeerConnected(false);
  }

  useEffect(() => () => cleanup(), []);

  function connectSocket(roomCode) {
    cleanup();
    const socket = io(SIGNAL_URL, { transports: ["websocket", "polling"] });
    socketRef.current = socket;
    socket.on("connect", () => socket.emit("join-room", roomCode));
    socket.on("joined", () => setMessage("Salle prête. En attente de l’autre appareil…"));
    socket.on("room-error", (err) => { setStatus("error"); setMessage(err); });
    socket.on("peer-left", () => { setPeerConnected(false); setMessage("L’autre appareil s’est déconnecté."); });
    socket.on("signal", async ({ type, data }) => {
      try {
        const pc = pcRef.current;
        if (!pc) return;
        if (type === "offer" && mode === "receive") {
          await pc.setRemoteDescription(data);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit("signal", { type: "answer", data: pc.localDescription });
        } else if (type === "answer" && mode === "send") {
          await pc.setRemoteDescription(data);
        } else if (type === "candidate" && data) {
          await pc.addIceCandidate(data);
        }
      } catch (e) { setMessage(`Connexion impossible : ${e.message}`); setStatus("error"); }
    });
    socket.on("peer-ready", async () => {
      if (mode === "send") await startOffer();
      else setMessage("Appareil trouvé. Connexion en cours…");
    });
    return socket;
  }

  function createPeer(role) {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
    });
    pcRef.current = pc;
    pc.onicecandidate = (event) => {
      if (event.candidate) socketRef.current?.emit("signal", { type: "candidate", data: event.candidate });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        setPeerConnected(true); setStatus("connected"); setMessage("Appareils connectés. Transfert sécurisé prêt.");
      }
      if (["failed", "disconnected"].includes(pc.connectionState)) {
        setPeerConnected(false); setMessage("Connexion interrompue. Réessayez."); setStatus("error");
      }
    };
    if (role === "receive") {
      pc.ondatachannel = (event) => setupChannel(event.channel);
    } else {
      setupChannel(pc.createDataChannel("flashtransfer", { ordered: true }));
    }
    return pc;
  }

  function setupChannel(channel) {
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = 1024 * 1024;
    channelRef.current = channel;
    channel.onopen = () => {
      setPeerConnected(true); setStatus("connected"); setMessage("Connecté ! Vous pouvez transférer.");
    };
    channel.onclose = () => { setPeerConnected(false); };
    channel.onmessage = handleIncoming;
  }

  async function startOffer() {
    if (pcRef.current) return;
    const pc = createPeer("send");
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socketRef.current?.emit("signal", { type: "offer", data: pc.localDescription });
    setMessage("Demande de connexion envoyée…");
  }

  function startSending() {
    if (!files.length) { setMessage("Choisissez au moins un fichier."); return; }
    setMode("send"); setStatus("connecting"); setMessage("Création de votre salle…");
    const newCode = makeCode(); setCode(newCode); codeRef.current = newCode;
    connectSocket(newCode);
  }

  function joinRoom() {
    const c = typedCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (c.length < 4) { setMessage("Entrez le code reçu."); return; }
    setMode("receive"); setStatus("connecting"); setMessage("Connexion à la salle…");
    connectSocket(c);
    createPeer("receive");
  }

  async function handleIncoming(event) {
    if (typeof event.data === "string") {
      let packet;
      try { packet = JSON.parse(event.data); } catch { return; }
      if (packet.kind === "file-start") {
        incomingRef.current = { name: packet.name, type: packet.type, size: packet.size, chunks: [], received: 0 };
        setMessage(`Réception de ${packet.name}…`);
      } else if (packet.kind === "file-end" && incomingRef.current) {
        const f = incomingRef.current;
        const blob = new Blob(f.chunks, { type: f.type || "application/octet-stream" });
        const url = URL.createObjectURL(blob);
        setReceived((old) => [...old, { name: f.name, size: f.size, url }]);
        incomingRef.current = null;
        setProgress(100); setStatus("done"); setMessage("Fichier reçu avec succès !");
      }
    } else if (incomingRef.current) {
      const f = incomingRef.current;
      f.chunks.push(event.data); f.received += event.data.byteLength;
      setProgress(Math.min(100, Math.round((f.received / f.size) * 100)));
    }
  }

  async function sendFiles() {
    const channel = channelRef.current;
    if (!channel || channel.readyState !== "open") { setMessage("Connectez d’abord l’autre appareil."); return; }
    setStatus("transferring"); setProgress(0);
    const total = files.reduce((s, f) => s + f.size, 0);
    let overall = 0;
    const chunkSize = 64 * 1024;
    const waitForBuffer = async () => {
      while (channel.bufferedAmount > 4 * 1024 * 1024) {
        await new Promise((resolve) => {
          channel.addEventListener("bufferedamountlow", resolve, { once: true });
          setTimeout(resolve, 300);
        });
      }
    };
    try {
      for (const file of files) {
        channel.send(JSON.stringify({ kind: "file-start", name: file.name, type: file.type, size: file.size }));
        for (let offset = 0; offset < file.size; offset += chunkSize) {
          await waitForBuffer();
          const buffer = await file.slice(offset, offset + chunkSize).arrayBuffer();
          channel.send(buffer);
          overall += buffer.byteLength;
          setProgress(total ? Math.round(overall / total * 100) : 100);
        }
        channel.send(JSON.stringify({ kind: "file-end" }));
      }
      setStatus("done"); setMessage("Transfert terminé !");
    } catch (e) { setStatus("error"); setMessage(`Erreur de transfert : ${e.message}`); }
  }

  function chooseFiles(e) { setFiles((old) => [...old, ...Array.from(e.target.files || [])]); e.target.value = ""; }
  function reset() {
    cleanup(); setFiles([]); setReceived([]); setProgress(0); setStatus("idle");
    setMessage("Prêt à transférer"); setCode(makeCode()); setTypedCode("");
  }
  async function copyCode() {
    try { await navigator.clipboard.writeText(code); setMessage("Code copié !"); }
    catch { setMessage("Copie indisponible sur ce navigateur."); }
  }

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#"><span className="brand-icon"><Zap size={21} fill="currentColor" /></span><span>FlashTransfer</span></a>
      <span className="secure"><ShieldCheck size={15}/> Transfert chiffré de bout en bout</span>
    </header>
    <main>
      <section className="hero">
        <div className="eyebrow"><span className="pulse"></span> PARTAGE SIMPLE, PARTOUT</div>
        <h1>Vos fichiers.<br/><span>À la vitesse de l’éclair.</span></h1>
        <p>Envoyez photos, vidéos et documents entre téléphones et ordinateurs, sans câble.</p>
        <div className="device-pills"><span><Smartphone size={15}/> Téléphones</span><span><Laptop size={15}/> Ordinateurs</span><span><Wifi size={15}/> Wi-Fi & Internet</span></div>
      </section>

      <section className="transfer-card">
        <div className="tabs">
          <button className={mode === "send" ? "tab active" : "tab"} onClick={() => { setMode("send"); setMessage("Choisissez vos fichiers à envoyer."); }}><ArrowUpFromLine size={17}/> Envoyer</button>
          <button className={mode === "receive" ? "tab active" : "tab"} onClick={() => { setMode("receive"); setMessage("Entrez le code de l’appareil expéditeur."); }}><ArrowDownToLine size={17}/> Recevoir</button>
        </div>

        {mode === "send" ? <div className="panel">
          <div className="panel-heading"><div><h2>Envoyer des fichiers</h2><p>Sélectionnez ce que vous souhaitez partager.</p></div><span className="step">01 / 02</span></div>
          <button className="dropzone" onClick={() => fileInput.current?.click()}>
            <span className="upload-icon"><Upload size={24}/></span><strong>Choisir des fichiers</strong><span>Photos, vidéos, PDF et autres documents</span><small>Les fichiers restent sur vos appareils</small>
          </button>
          <input ref={fileInput} type="file" multiple hidden onChange={chooseFiles}/>
          {files.length > 0 && <div className="file-list">
            <div className="list-head"><strong>{files.length} fichier(s) sélectionné(s)</strong><button className="text-button" onClick={() => setFiles([])}>Tout retirer</button></div>
            {files.map((f, i) => <div className="file-row" key={`${f.name}-${i}`}><span className="file-icon">{fileIcon(f)}</span><span className="file-info"><b>{f.name}</b><small>{formatBytes(f.size)}</small></span><button className="icon-button" onClick={() => setFiles(files.filter((_, n) => n !== i))}><X size={16}/></button></div>)}
          </div>}
          <button className="primary" onClick={startSending} disabled={!files.length || status === "connecting"}><Send size={17}/> Créer un code de transfert</button>
          {code && status !== "idle" && <div className="room-box">
            <div className="room-top"><div><span className="mini-label">VOTRE CODE DE CONNEXION</span><div className="room-code">{code}</div></div><button className="copy-button" onClick={copyCode}><Copy size={15}/> Copier</button></div>
            <p>Sur l’autre appareil, ouvrez FlashTransfer puis choisissez « Recevoir » et saisissez ce code.</p>
            <button className="qr-toggle" onClick={() => setShowQr(!showQr)}><QrCode size={16}/> {showQr ? "Masquer" : "Afficher"} le QR code</button>
            {showQr && <div className="qr-wrap"><QRCodeSVG value={`${window.location.origin}/?code=${code}`} size={150}/></div>}
          </div>}
          {peerConnected && <button className="primary send-now" onClick={sendFiles}><ArrowUpFromLine size={17}/> Envoyer maintenant</button>}
        </div> : <div className="panel">
          <div className="panel-heading"><div><h2>Recevoir des fichiers</h2><p>Entrez le code affiché sur l’autre appareil.</p></div><span className="step">01 / 02</span></div>
          <div className="code-entry"><label htmlFor="room-code">CODE DE TRANSFERT</label><input id="room-code" value={typedCode} onChange={(e) => setTypedCode(e.target.value.toUpperCase().slice(0, 8))} placeholder="EX. A7K9Q2" maxLength={8}/></div>
          <button className="primary" onClick={joinRoom} disabled={status === "connecting"}><Link2 size={17}/> Se connecter</button>
          <div className="receive-hint"><MonitorSmartphone size={20}/><span>Gardez cette page ouverte pendant le transfert. Acceptez uniquement les fichiers d’une personne de confiance.</span></div>
          {received.length > 0 && <div className="file-list"><strong>Fichiers reçus</strong>{received.map((f, i) => <a className="file-row received-row" href={f.url} download={f.name} key={i}><span className="file-icon"><Check/></span><span className="file-info"><b>{f.name}</b><small>{formatBytes(f.size)}</small></span><span className="download-label">Télécharger</span></a>)}</div>}
        </div>}

        {(status === "transferring" || status === "done") && <div className="progress-area"><div className="progress-label"><span>{status === "done" ? "Transfert terminé" : "Transfert en cours…"}</span><b>{progress}%</b></div><div className="progress-track"><div className="progress-fill" style={{width: `${progress}%`}}/></div></div>}
        <div className={`status-line ${status === "error" ? "error" : ""}`}><span className={`status-dot ${peerConnected ? "online" : ""}`}></span>{message}</div>
        {status !== "idle" && <button className="reset-button" onClick={reset}>Nouveau transfert</button>}
      </section>

      <section className="how">
        <h2>Comment ça marche ?</h2>
        <div className="how-grid"><article><span>1</span><h3>Choisissez</h3><p>Sélectionnez vos fichiers à envoyer.</p></article><article><span>2</span><h3>Connectez</h3><p>Partagez le code avec l’autre appareil.</p></article><article><span>3</span><h3>Transférez</h3><p>Envoyez directement entre appareils.</p></article></div>
      </section>
    </main>
    <footer><span>© 2026 FlashTransfer</span><span><ShieldCheck size={14}/> Vos fichiers ne sont pas enregistrés par FlashTransfer.</span></footer>
  </div>;
}

createRoot(document.getElementById("root")).render(<App/>);
