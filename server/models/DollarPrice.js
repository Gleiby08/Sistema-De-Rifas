// c:\Users\Gleib\Desktop\Sistema De Rifas\server\models\DollarPrice.js
const mongoose = require('mongoose');

const DollarPriceSchema = new mongoose.Schema({
    price: {
        type: Number,
        required: true
    },
    lastUpdated: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('DollarPrice', DollarPriceSchema);
