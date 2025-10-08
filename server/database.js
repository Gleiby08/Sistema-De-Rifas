const mongoose = require('mongoose');

const connectDB = async () => {
    try {
        // Intentamos conectar a la base de datos usando la URI del .env
        const conn = await mongoose.connect(process.env.MONGODB_URI);

        // Si la conexión es exitosa, lo mostramos en la consola
        console.log(`MongoDB Conectado: ${conn.connection.host}`);

    } catch (error) {
        // Si hay un error, lo mostramos y terminamos el proceso del servidor
        console.error(`Error al conectar con MongoDB: ${error.message}`);
        process.exit(1); // Detiene la aplicación si no se puede conectar a la BD
    }
};

module.exports = connectDB;