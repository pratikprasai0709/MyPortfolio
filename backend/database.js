const mongoose = require("mongoose");

let connectionPromise;

async function connectDatabase() {
  if (!process.env.MONGODB_URI) {
    const error = new Error("MongoDB is not configured. Set MONGODB_URI in the server environment.");
    error.status = 503;
    throw error;
  }

  if (mongoose.connection.readyState === 1) return mongoose.connection;

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 5,
      bufferCommands: false,
    }).catch((error) => {
      connectionPromise = undefined;
      throw error;
    });
  }

  await connectionPromise;
  return mongoose.connection;
}

module.exports = { connectDatabase };
