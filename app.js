const bcrypt = require('bcryptjs');
const express = require('express');
const cors = require('cors');
const db = require('./config/db'); // Pastikan ini mengarah ke file db.js yang benar

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(express.json());

// ==========================================
// 1. TEST ROUTE (Cek Server Nyala)
// ==========================================
app.get('/', (req, res) => {
    res.send('Server Learnexus Berjalan! 🚀');
});

// ==========================================
// 2. API: AMBIL SEMUA COURSE
// ==========================================
app.get('/api/courses', async (req, res) => {
    try {
        console.log("Menerima request GET /api/courses..."); // Debug log
        const [courses] = await db.query('SELECT * FROM courses');
        
        for (let course of courses) {
            const [tags] = await db.query('SELECT tag_name FROM course_tags WHERE course_id = ?', [course.id]);
            course.tags = tags.map(t => t.tag_name);
        }

        res.status(200).json(courses); // Kirim data courses
    } catch (error) {
        console.error("Error:", error);
        res.status(500).json({ message: error.message });
    }
});

// ==========================================
// 3. API: DETAIL COURSE
// ==========================================
app.get('/api/courses/:id', async (req, res) => {
    const courseId = req.params.id;
    const userId = req.query.user_id; // Tambahkan ini: terima user_id

    try {
        const [courseRows] = await db.query('SELECT * FROM courses WHERE id = ?', [courseId]);
        if (courseRows.length === 0) return res.status(404).json({ message: "Kursus tidak ditemukan" });
        
        const course = courseRows[0];
        const [tagRows] = await db.query('SELECT tag_name FROM course_tags WHERE course_id = ?', [courseId]);
        course.tags = tagRows.map(t => t.tag_name);

        // QUERY MODULES + STATUS (LEFT JOIN)
        let moduleQuery = `
            SELECT m.id, m.title, m.description, m.duration, m.type, m.order_index, m.content_data,
            COALESCE(ump.is_completed, 0) as is_completed 
            FROM modules m
            LEFT JOIN user_module_progress ump ON m.id = ump.module_id AND ump.user_id = ?
            WHERE m.course_id = ? 
            ORDER BY m.order_index ASC
        `;
        
        const [modules] = await db.query(moduleQuery, [userId || 0, courseId]);
        
        // Convert is_completed (1/0) to boolean (true/false)
        modules.forEach(m => {
            m.is_completed = m.is_completed === 1;
        });

        course.modules = modules;

        res.status(200).json(course);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ==========================================
// 4. API: DETAIL MODUL
// ==========================================
app.get('/api/modules/:id', async (req, res) => {
    const moduleId = req.params.id;
    try {
        const [rows] = await db.query('SELECT * FROM modules WHERE id = ?', [moduleId]);
        if (rows.length === 0) return res.status(404).json({ message: "Modul tidak ditemukan" });

        const moduleData = rows[0];
        if (moduleData.type === 'QUIZ' && moduleData.content_data) {
            try { moduleData.content_data = JSON.parse(moduleData.content_data); } catch (e) {}
        }

        res.status(200).json(moduleData);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ==========================================
// 5. API: REGISTER USER
// URL: POST http://localhost:3000/api/register
// ==========================================
app.post('/api/register', async (req, res) => {
    const { name, email, password } = req.body;

    // Validasi input
    if (!name || !email || !password) {
        return res.status(400).json({ success: false, message: "Semua kolom harus diisi!" });
    }

    try {
        // 1. Cek apakah email sudah ada?
        const [existingUser] = await db.query('SELECT email FROM users WHERE email = ?', [email]);
        if (existingUser.length > 0) {
            return res.status(400).json({ success: false, message: "Email sudah terdaftar!" });
        }

        // 2. Enkripsi Password (Hashing)
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // 3. Masukkan ke Database
        await db.query(
            'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
            [name, email, hashedPassword]
        );

        res.status(201).json({
            success: true,
            message: "Registrasi berhasil! Silakan login."
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Terjadi kesalahan server" });
    }
});
// ==========================================
// 6. API: LOGIN USER
// URL: POST http://localhost:3000/api/login
// ==========================================
app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ success: false, message: "Email dan password wajib diisi" });
    }

    try {
        // 1. Cari user berdasarkan email
        const [users] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
        
        if (users.length === 0) {
            return res.status(401).json({ success: false, message: "Email tidak ditemukan" });
        }

        const user = users[0];

        // 2. Cek Password (Bcrypt)
        // Note: Jika kamu belum enkripsi password di database (masih teks biasa), 
        // gunakan: if (password !== user.password_hash)
        
        const isMatch = await bcrypt.compare(password, user.password_hash);

        if (!isMatch) {
            return res.status(401).json({ success: false, message: "Password salah!" });
        }

        // 3. Login Sukses
        res.status(200).json({
            success: true,
            message: "Login Berhasil",
            user: {
                id: user.id,
                name: user.name,
                email: user.email
            }
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Terjadi kesalahan server" });
    }
});

// ==========================================
// 7. API: UPDATE PROGRESS (Tandai Selesai)
// URL: POST http://localhost:3000/api/progress
// ==========================================
app.post('/api/progress', async (req, res) => {
    const { user_id, course_id, module_id } = req.body;

    if (!user_id || !course_id || !module_id) {
        return res.status(400).json({ success: false, message: "Data tidak lengkap" });
    }

    try {
        // 1. Simpan/Update status modul menjadi COMPLETED
        await db.query(
            `INSERT INTO user_module_progress (user_id, course_id, module_id, is_completed, completed_at) 
             VALUES (?, ?, ?, 1, NOW())
             ON DUPLICATE KEY UPDATE is_completed = 1, completed_at = NOW()`,
            [user_id, course_id, module_id]
        );

        // 2. (Opsional) Hitung Persentase Course (Sederhana)
        // Hitung total modul di course ini
        const [totalRows] = await db.query('SELECT COUNT(*) as total FROM modules WHERE course_id = ?', [course_id]);
        const totalModules = totalRows[0].total;

        // Hitung modul yang sudah user selesaikan di course ini
        const [doneRows] = await db.query('SELECT COUNT(*) as done FROM user_module_progress WHERE user_id = ? AND course_id = ? AND is_completed = 1', [user_id, course_id]);
        const doneModules = doneRows[0].done;

        // Hitung persen
        const percent = Math.round((doneModules / totalModules) * 100);

        // Update tabel user_course_progress
        await db.query(
            `INSERT INTO user_course_progress (user_id, course_id, progress_percent, last_accessed_at)
             VALUES (?, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE progress_percent = ?, last_accessed_at = NOW()`,
            [user_id, course_id, percent, percent]
        );

        res.status(200).json({ success: true, message: "Progress tersimpan", progress: percent });

    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// Jalankan Server
app.listen(PORT, () => {
    console.log(`Server berjalan di port ${PORT}`);
});