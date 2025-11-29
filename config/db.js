const mysql = require('mysql2');

const pool = mysql.createPool({
    host: 'localhost',
    user: 'root',       // Default user Laragon
    password: '',       // Default password Laragon (kosong)
    database: 'learnexus_db' // Nama database yang kita buat tadi
});

module.exports = pool.promise(); // Kita pakai mode Promise biar kodingnya rapi (async/await)