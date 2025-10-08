// Archivo: server/server.js

// Importamos 'path' para construir rutas de archivo de forma segura
const path = require('path');
// Le decimos a dotenv que cargue el archivo .env que está en la misma carpeta que este script
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');
const nodemailer = require('nodemailer');
const cors = require('cors');
const connectDB = require('./database'); // Importamos nuestra función de conexión
const Raffle = require('./models/Raffle'); // Importamos nuestro modelo de Rifa

const app = express();
const PORT = 3000; // El puerto donde correrá nuestro servidor

// --- Middlewares ---
app.use(cors()); // Permite peticiones desde otros orígenes (tu frontend)
app.use(express.json()); // Permite al servidor entender JSON en el cuerpo de las peticiones

// --- Servir Archivos Estáticos (Frontend) ---
// Le decimos a Express que sirva los archivos HTML, CSS y JS desde la carpeta raíz del proyecto.
app.use(express.static(path.join(__dirname, '..')));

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

// --- Rutas de la API ---

// --- API de Rifas (CRUD) ---

// GET /api/raffles - Obtener todas las rifas
app.get('/api/raffles', async (req, res) => {
    try {
        const raffles = await Raffle.find().sort({ createdAt: -1 }); // Más recientes primero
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
        const updatedRaffle = await Raffle.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
        if (!updatedRaffle) {
            return res.status(404).json({ message: 'Rifa no encontrada.' });
        }
        res.json(updatedRaffle);
    } catch (error) {
        console.error(`Error al actualizar la rifa ${req.params.id}:`, error);
        res.status(400).json({ message: 'Error al actualizar la rifa.', error: error.message });
    }
});

// DELETE /api/raffles/:id - Eliminar una rifa
app.delete('/api/raffles/:id', async (req, res) => {
    // Esta ruta la implementaremos en el futuro si es necesaria
    res.status(510).json({ message: 'La eliminación aún no está implementada en el backend.' });
});

// Nueva ruta para actuar como proxy para la API del dólar
app.get('/api/dollar-price', async (req, res) => {
    try {
        const apiResponse = await fetch('https://pydolarvenezuela-api.vercel.app/api/v1/dollar');
        if (!apiResponse.ok) {
            throw new Error(`Error al contactar la API externa: ${apiResponse.statusText}`);
        }
        const data = await apiResponse.json();
        res.json(data);
    } catch (error) {
        console.error('Error en el proxy de la tasa del dólar:', error);
        res.status(500).json({ message: 'Error al obtener la tasa del dólar desde el servidor.' });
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
        res.status(500).json({ message: 'Error interno al enviar el correo.' });
    }
});


// --- Iniciar el servidor ---
app.listen(PORT, () => {
    console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
