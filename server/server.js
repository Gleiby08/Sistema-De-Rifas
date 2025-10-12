// Archivo: server/server.js

// Importamos 'path' para construir rutas de archivo de forma segura
const path = require('path');
// Cargamos las variables de entorno desde el archivo .env en la raíz del proyecto
// Esto es principalmente para desarrollo local. En producción (Render), las variables se establecen en el dashboard.
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

// Verificamos que la variable MONGODB_URI esté presente, ya sea desde .env o desde el entorno de Render.
// Esta es la comprobación más importante.
if (!process.env.MONGODB_URI) {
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
// Aumentamos el límite del payload para aceptar imágenes en Base64.
// El límite por defecto es muy bajo (100kb). Lo subimos a 10mb.
app.use(express.json({ limit: '100mb' }));
// Hacemos lo mismo para datos codificados en URL, para mayor robustez.
app.use(express.urlencoded({ limit: '100mb', extended: true }));


// --- Conectar a la Base de Datos ---
connectDB();

// --- Configuración de Nodemailer ---
// Creamos un "transportador" que sabe cómo enviar correos a través de Gmail
// Se utiliza una configuración explícita (host, port, secure) en lugar de solo `service: 'gmail'`
// para mejorar la compatibilidad y evitar problemas de "Connection timeout" en entornos de servidor como Render.
const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 587, // Cambiamos al puerto 587, que es el puerto estándar para SMTP con STARTTLS.
    secure: false, // `secure: false` es necesario para el puerto 587, ya que la conexión se inicia sin cifrar y luego se actualiza a TLS.
    auth: {
        user: process.env.EMAIL_USER, // Tu correo desde el archivo .env
        pass: process.env.EMAIL_PASS, // Tu contraseña de aplicación desde .env
    },
    // Opciones adicionales para mejorar la resiliencia en entornos de nube
    pool: true, // Habilita el uso de un pool de conexiones para reutilizarlas, mejorando el rendimiento.
    maxConnections: 3, // Limita el número de conexiones simultáneas para no sobrecargar el servicio.
    socketTimeout: 30000, // Tiempo de espera para la inactividad del socket (30 segundos).
    connectionTimeout: 15000, // Tiempo de espera para establecer la conexión (15 segundos).
    greetingTimeout: 10000, // Tiempo de espera para el saludo del servidor SMTP (10 segundos).
    tls: {
        rejectUnauthorized: false // Necesario en algunos entornos de servidor para evitar errores de certificado
    },
});

// Polyfill para fetch si no está disponible globalmente en Node.js < 18
// Esto asegura que `fetch` funcione en el backend.
if (typeof globalThis.fetch === 'undefined') {
    globalThis.fetch = require('node-fetch');
}

// =================================================================
// RUTA DE VERIFICACIÓN DE NODEMAILER (PARA DEBUGGING EN RENDER)
// =================================================================
// Esta ruta nos permite probar si Nodemailer puede conectarse a Gmail.
// Para usarla, sube el código a Render y luego visita https://tu-dominio.onrender.com/api/check-email
app.get('/api/check-email', async (req, res) => {
    try {
        // Intenta verificar la conexión y la autenticación con el servidor SMTP de Gmail
        await transporter.verify();
        res.status(200).json({ success: true, message: 'Conexión con Gmail verificada exitosamente. Nodemailer está listo para enviar correos.' });
    } catch (error) {
        console.error('Error en la verificación de Nodemailer:', error);
        // Devolvemos el error completo para poder diagnosticarlo
        res.status(500).json({ success: false, message: 'Fallo en la verificación de Nodemailer.', error: error });
    }
});

// --- Rutas de la API ---

// =================================================================
// RUTAS DE RIFAS (/api/raffles)
// =================================================================

// OBTENER TODAS LAS RIFAS
app.get('/api/raffles', async (req, res) => {
    try {
        // Optimización: En lugar de usar .populate() que puede ser muy lento si hay
        // muchos participantes, obtenemos las rifas y luego agregamos el conteo
        // de participantes a cada una. Esto es mucho más eficiente.
        const rafflesData = await Raffle.find().sort({ createdAt: -1 }).lean(); // .lean() para objetos JS planos

        const raffles = rafflesData.map(raffle => ({
            ...raffle,
            participants: raffle.participants || [] // Aseguramos que 'participants' sea un array
        }));

        res.json(raffles);
    } catch (error) {
        console.error('Error al obtener las rifas:', error);
        res.status(500).json({ message: 'Error del servidor al obtener rifas.' });
    }
});

// OBTENER UNA RIFA ESPECÍFICA (con participantes)
app.get('/api/raffles/:id', async (req, res) => {
    try {
        // Usamos .populate() para cargar los datos completos de los participantes
        const raffle = await Raffle.findById(req.params.id).populate('participants');
        if (!raffle) {
            return res.status(404).json({ message: 'Rifa no encontrada.' });
        }
        res.json(raffle);
    } catch (error) {
        console.error(`Error al obtener la rifa ${req.params.id}:`, error);
        res.status(500).json({ message: 'Error del servidor al obtener la rifa.' });
    }
});

// CREAR UNA NUEVA RIFA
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

// ACTUALIZAR UNA RIFA EXISTENTE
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

// ELIMINAR UNA RIFA (y sus participantes asociados)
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

// ELIMINAR UN PARTICIPANTE DE UNA RIFA ESPECÍFICA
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
        // Devolvemos la rifa actualizada con la lista de participantes populada
        const updatedRaffle = await Raffle.findById(raffleId).populate('participants');
        // Enviamos una respuesta JSON para que el frontend la procese correctamente.
        res.status(200).json({ message: 'Participante eliminado exitosamente.', updatedRaffle });
    } catch (error) {
        console.error(`Error al eliminar participante:`, error);
        res.status(500).json({ message: 'Error del servidor al eliminar el participante.' });
    }
});


// =================================================================
// RUTAS DE PARTICIPANTES (/api/participants)
// =================================================================


// CREAR UN NUEVO PARTICIPANTE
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

// ACTUALIZAR UN PARTICIPANTE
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

// =================================================================
// RUTAS DE SERVICIOS (ej. Correo)
// =================================================================

// ENVIAR CORREO DE CONFIRMACIÓN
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


// =================================================================
// SERVIR ARCHIVOS ESTÁTICOS (FRONTEND)
// =================================================================
// IMPORTANTE: Esta sección debe ir DESPUÉS de todas las rutas de la API para que no interfiera con ellas.
// --- Servir Archivos Estáticos del Frontend ---
// Esta sección debe ir al FINAL, justo antes de iniciar el servidor,
// pero la ruta catch-all ('*') debe ser la última de todas.

// 1. Sirve la carpeta 'assets' (imágenes, sonidos, etc.) desde la ruta /assets
//    Esto asegura que peticiones como /assets/logo.png se resuelvan correctamente.
app.use('/assets', express.static(path.join(__dirname, '..', 'assets')));

// 2. Sirve los archivos estáticos principales (index.html, styles.css, script.js) desde la carpeta raíz.
//    Esto manejará peticiones a /, /script.js, etc.
app.use(express.static(path.join(__dirname, '..')));

// 3. Ruta "catch-all": Para cualquier otra petición que no sea de API ni un archivo estático,
//    sirve el index.html. Esto es crucial para que el enrutamiento del lado del cliente en una SPA funcione.
//    Debe ser la ÚLTIMA ruta que se define.
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'index.html'));
});

// Iniciar el servidor
app.listen(PORT, () => {
    console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
