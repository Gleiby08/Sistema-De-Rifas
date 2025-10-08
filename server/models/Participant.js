const mongoose = require('mongoose');

const ParticipantSchema = new mongoose.Schema({
    raffle: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Raffle',
        required: true,
        index: true // Mejora el rendimiento al buscar participantes de una rifa
    },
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
}, {
    timestamps: true
});

// Evitar participantes duplicados (mismo teléfono en la misma rifa)
ParticipantSchema.index({ raffle: 1, phone: 1 }, { unique: true });

module.exports = mongoose.model('Participant', ParticipantSchema);