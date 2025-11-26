const express = require("express");
const cors = require("cors");
require("dotenv").config();

// 🔥 TEST ENV DI SINI
console.log("DB_HOST:", process.env.DB_HOST);
console.log("DB_USER:", process.env.DB_USER);
console.log("DB_PASSWORD:", process.env.DB_PASSWORD);
console.log("DB_NAME:", process.env.DB_NAME);

const db = require("./config/db");

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.json({ message: "API berjalan!" });
});

app.listen(3000, () => {
  console.log("Server berjalan di port 3000");
});
