const mongoose = require('mongoose');

// Sub-esquema para los premios
const PrizeSchema = new mongoose.Schema({
    description: { type: String, required: true },
    image: { type: String, default: null } // Guardaremos la imagen como una URL base64
});

// Sub-esquema para los participantes
const ParticipantSchema = new mongoose.Schema({
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String },
    numbers: [{ type: Number }],
    amount: { type: Number, required: true },
    paymentMethod: { type: String, required: true },
    status: { type: String, enum: ['paid', 'pending'], default: 'pending' },
    referenceNumber: { type: String },
    paymentScreenshot: { type: String }, // URL base64
    registeredAt: { type: Date, default: Date.now }
});

// Sub-esquema para los ganadores
const WinnerSchema = new mongoose.Schema({
    prizeDescription: { type: String, required: true },
    number: { type: Number, required: true },
    // Guardamos una copia de los datos del participante para evitar problemas si se elimina
    participant: {
        name: String,
        phone: String,
        email: String
    }
});

// Esquema principal de la Rifa
const RaffleSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'El nombre de la rifa es obligatorio.'],
        trim: true
    },
    prizes: [PrizeSchema],
    ticketPrice: { type: Number, default: 0 },
    maxNumbers: { type: Number, default: 100 },
    drawDate: { type: Date },
    participants: [ParticipantSchema],
    soldNumbers: [{ type: Number }],
    isCompleted: { type: Boolean, default: false },
    winners: [WinnerSchema],
    completedAt: { type: Date }
}, {
    // Añade automáticamente los campos createdAt y updatedAt
    timestamps: true
});

// Mongoose usa el nombre del modelo para crear la colección en la base de datos.
// 'Raffle' se convertirá en 'raffles'.
module.exports = mongoose.model('Raffle', RaffleSchema);