const mongoose = require('mongoose');

const MONGO_URL =
  process.env.MONGO_URL ||
  'mongodb+srv://V7haan:<VIHU@12345>@cluster0.7fldtcg.mongodb.net/chatbox';

async function connectToDatabase() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  await mongoose.connect(MONGO_URL, {
    serverSelectionTimeoutMS: 5000,
  });

  return mongoose.connection;
}

module.exports = {
  connectToDatabase,
};

