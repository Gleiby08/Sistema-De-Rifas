// Archivo: server/server.js

// Importamos 'path' para construir rutas de archivo de forma segura
const path = require('path');
// Cargamos las variables de entorno desde el archivo .env en la raíz del proyecto
const dotenvResult = require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

// Verificamos si dotenv cargó las variables correctamente y si MONGODB_URI está presente
if (dotenvResult.error || !process.env.MONGODB_URI) {
    console.error('FATAL ERROR: No se pudo cargar el archivo .env o la variable MONGODB_URI no está definida.');
    process.exit(1);
}

const express = require('express');
const nodemailer = require('nodemailer');
const fetch = require('node-fetch'); // Importamos node-fetch para usar fetch en el backend
const cors = require('cors');
const connectDB = require('./database'); // Importamos la función de conexión
const Raffle = require('../Raffle.js'); // Corregimos la ruta para apuntar a la raíz del proyecto
const Participant = require('./models/Participant'); // Importamos el nuevo modelo


const app = express();
// Usamos el puerto que nos asigne Render (a través de process.env.PORT)
// o el puerto 3000 si estamos en desarrollo local.
const PORT = process.env.PORT || 3000;

// --- Middlewares ---
app.use(cors()); // Permite peticiones desde otros orígenes (tu frontend)
app.use(express.json()); // Permite al servidor entender JSON en el cuerpo de las peticiones

// --- Conectar a la Base de Datos ---
connectDB();

// --- Configuración de Nodemailer ---
// Creamos un "transportador" que sabe cómo enviar correos a través de Gmail
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER, // Tu correo desde el archivo .env
        pass: process.env.EMAIL_PASS, // Tu contraseña de aplicación desde .env
    },
});

// Polyfill para fetch si no está disponible globalmente en Node.js < 18
// Esto asegura que `fetch` funcione en el backend.
if (typeof globalThis.fetch === 'undefined') {
    globalThis.fetch = require('node-fetch');
}

// --- Rutas de la API ---

// --- API de Rifas (CRUD) ---

// GET /api/raffles - Obtener todas las rifas
app.get('/api/raffles', async (req, res) => {
    try {
        // Usamos .populate() para cargar los datos de los participantes en cada rifa
        const raffles = await Raffle.find().populate('participants').sort({ createdAt: -1 });
        res.json(raffles);
    } catch (error) {
        console.error('Error al obtener las rifas:', error);
        res.status(500).json({ message: 'Error del servidor al obtener rifas.' });
    }
});

// POST /api/raffles - Crear una nueva rifa
app.post('/api/raffles', async (req, res) => {
    try {
        // El cuerpo de la petición (req.body) ya debe tener el formato correcto
        const newRaffle = new Raffle(req.body);
        await newRaffle.save();
        res.status(201).json(newRaffle); // 201 = Creado
    } catch (error) {
        console.error('Error al crear la rifa:', error);
        res.status(400).json({ message: 'Error al crear la rifa.', error: error.message });
    }
});

// PUT /api/raffles/:id - Actualizar una rifa existente
app.put('/api/raffles/:id', async (req, res) => {
    try {
        // Ahora, simplemente actualizamos la rifa con los datos que vienen en el body.
        const updatedRaffle = await Raffle.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true }).populate('participants');
        if (!updatedRaffle) {
            return res.status(404).json({ message: 'Rifa no encontrada.' });
        }
        res.json(updatedRaffle);
    } catch (error) {
        console.error(`Error al actualizar la rifa ${req.params.id}:`, error);
        res.status(400).json({ message: 'Error al actualizar la rifa.', error: error.message });
    }
});

// POST /api/participants - Crear un nuevo participante
app.post('/api/participants', async (req, res) => {
    try {
        const newParticipant = new Participant(req.body);
        await newParticipant.save();

        // Añadir la referencia del participante a la rifa correspondiente
        await Raffle.findByIdAndUpdate(newParticipant.raffle, { $addToSet: { participants: newParticipant._id } });

        res.status(201).json(newParticipant);
    } catch (error) {
        console.error('Error al crear el participante:', error);
        res.status(400).json({ message: 'Error al crear el participante.', error: error.message });
    }
});

// PUT /api/participants/:id - Actualizar un participante
app.put('/api/participants/:id', async (req, res) => {
    try {
        const updatedParticipant = await Participant.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
        if (!updatedParticipant) {
            return res.status(404).json({ message: 'Participante no encontrado.' });
        }
        res.json(updatedParticipant);
    } catch (error) {
        console.error(`Error al actualizar el participante ${req.params.id}:`, error);
        res.status(400).json({ message: 'Error al actualizar el participante.', error: error.message });
    }
});

// DELETE /api/raffles/:id - Eliminar una rifa
app.delete('/api/raffles/:id', async (req, res) => {
    try {
        const raffle = await Raffle.findById(req.params.id);
        if (!raffle) {
            return res.status(404).json({ message: 'Rifa no encontrada para eliminar.' });
        }

        // Eliminar todos los participantes asociados a esta rifa
        await Participant.deleteMany({ _id: { $in: raffle.participants } });

        // Ahora, eliminar la rifa
        await Raffle.findByIdAndDelete(req.params.id);

        res.json({ message: 'Rifa eliminada exitosamente.' });
    } catch (error) {
        console.error(`Error al eliminar la rifa ${req.params.id}:`, error);
        res.status(500).json({ message: 'Error del servidor al eliminar la rifa.' });
    }
});

// DELETE /api/raffles/:raffleId/participants/:participantId - Eliminar un participante de una rifa
app.delete('/api/raffles/:raffleId/participants/:participantId', async (req, res) => {
    try {
        const { raffleId, participantId } = req.params;

        // Encontrar la rifa
        const raffle = await Raffle.findById(raffleId);
        if (!raffle) {
            return res.status(404).json({ message: 'Rifa no encontrada.' });
        }

        // Eliminar el participante de su colección
        const participant = await Participant.findByIdAndDelete(participantId);
        if (!participant) {
            return res.status(404).json({ message: 'Participante no encontrado.' });
        }
        const numbersToRemove = participant.numbers;

        // Eliminar la referencia del participante del array en la rifa
        raffle.participants.pull(participant._id);

        // Eliminar los números del participante de la lista de números vendidos
        raffle.soldNumbers = raffle.soldNumbers.filter(num => !numbersToRemove.includes(num));

        await raffle.save();
        res.json({ message: 'Participante eliminado exitosamente.', updatedRaffle: await Raffle.findById(raffleId).populate('participants') });
    } catch (error) {
        console.error(`Error al eliminar participante:`, error);
        res.status(500).json({ message: 'Error del servidor al eliminar el participante.' });
    }
});

// La ruta que nuestro frontend llamará para enviar el correo
app.post('/api/send-confirmation', async (req, res) => {
    // Obtenemos los datos que el frontend nos envió
    const { to_email, participant_name, raffle_name, numbers_list_html } = req.body;

    // Validación simple
    if (!to_email || !participant_name || !raffle_name || !numbers_list_html) {
        return res.status(400).json({ message: 'Faltan datos para enviar el correo.' });
    }

    // Opciones del correo
    const mailOptions = {
        from: `"Sistema de Rifas" <${process.env.EMAIL_USER}>`,
        to: to_email,
        subject: `Confirmación de tu participación en la rifa "${raffle_name}"`,
        html: `
            <p>¡Hola, ${participant_name}!</p>
            <p>Gracias por participar en la rifa <b>"${raffle_name}"</b>.</p>
            <p>Tus números de la suerte son:</p>
            <ul>
                ${numbers_list_html}
            </ul>
            <p>¡Mucha suerte! 🍀</p>
        `,
    };

    try {
        // Intentamos enviar el correo
        await transporter.sendMail(mailOptions);
        console.log(`Correo de confirmación enviado a: ${to_email}`);
        res.status(200).json({ message: 'Correo enviado exitosamente.' });
    } catch (error) {
        console.error('Error al enviar el correo:', error);
        // Devolvemos un mensaje de error más específico al frontend.
        // Esto nos ayudará a diagnosticar si el problema es de autenticación, etc.
        const errorMessage = error.response || error.message || 'Error desconocido al enviar correo.';
        res.status(500).json({ message: `Fallo al enviar el correo: ${errorMessage}` });
    }
});

// --- Servir Archivos Estáticos (Frontend) ---
// IMPORTANTE: Esta sección debe ir DESPUÉS de todas las rutas de la API.
// Esto asegura que las peticiones a /api/* sean manejadas por la API y no se busquen como archivos.
app.use(express.static(path.join(__dirname, '..')));

// Ruta "catch-all" para servir index.html en cualquier otra petición que no sea de la API.
// Esto es útil para el enrutamiento del lado del cliente si lo añades en el futuro.
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'index.html'));
});

// --- Iniciar el servidor ---
app.listen(PORT, () => {
    console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
