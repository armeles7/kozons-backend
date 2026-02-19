require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const { createClient } = require('@supabase/supabase-js');
const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

// =========================
// CONFIGURATION
// =========================

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error("❌ Variables Supabase manquantes !");
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const app = express();
app.use(cors());
app.use(bodyParser.json());

// =========================
// ROUTE TEST SERVEUR
// =========================

app.get('/', (req, res) => {
    res.send("KOZONS serveur en ligne 🚀");
});

// =========================
// AUTH OTP SIMPLIFIÉ
// =========================

app.post('/send-otp', (req, res) => {
    const { phone } = req.body;
    console.log(`OTP envoyé à : ${phone}`);
    res.json({ success: true });
});

app.post('/verify-otp', (req, res) => {
    const { phone, otp } = req.body;

    if (otp === "123456") {
        res.json({ success: true, user_id: phone });
    } else {
        res.json({ success: false });
    }
});

// =========================
// UPLOAD AUDIO
// =========================

app.post('/upload-audio', async (req, res) => {
    try {
        const { filename, contentBase64 } = req.body;
        const buffer = Buffer.from(contentBase64, 'base64');

        // Stockage local temporaire
        const filepath = path.join(__dirname, filename);
        fs.writeFileSync(filepath, buffer);

        // Upload Supabase
        const { data, error } = await supabase.storage
            .from('audios')
            .upload(filename, fs.createReadStream(filepath), { upsert: true });

        // Supprimer fichier local
        fs.unlinkSync(filepath);

        if (error) {
            console.error("Erreur Supabase Storage:", error);
            return res.status(500).json({ success: false, error });
        }

        const publicURL = supabase.storage.from('audios').getPublicUrl(filename).data.publicUrl;
        res.json({ success: true, url: publicURL });

    } catch (err) {
        console.error("Erreur upload audio:", err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// =========================
// SERVEUR HTTP + WEBSOCKET
// =========================

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws) => {
    console.log("🔌 Client connecté");

    ws.on('message', async (data) => {
        try {
            const msg = JSON.parse(data.toString());

            if (!msg.content || !msg.sender_id) return;

            // Stockage Supabase
            let result;
            if (msg.group_id) {
                result = await supabase.from('group_messages').insert([msg]);
            } else {
                result = await supabase.from('messages').insert([msg]);
            }

            if (result.error) {
                console.error("Erreur Supabase:", result.error);
                return;
            }

            // Diffusion à tous les clients
            wss.clients.forEach(client => {
                if (client.readyState === WebSocket.OPEN) {
                    client.send(JSON.stringify(msg));
                }
            });

        } catch (err) {
            console.error("Erreur message WS:", err);
        }
    });

    ws.on('close', () => console.log("❌ Client déconnecté"));
});

// =========================
// LANCEMENT SERVEUR
// =========================

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`✅ KOZONS serveur en ligne sur port ${PORT}`);
});
