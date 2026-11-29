require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const { Pool } = require("pg");
const { MongoClient } = require("mongodb");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// ==========================================
// CONEXÃO POSTGRESQL (AWS RDS)
// ==========================================
const pgPool = new Pool({
  host: process.env.PG_HOST,
  port: Number(process.env.PG_PORT || 5432),
  database: process.env.PG_DATABASE,
  user: process.env.PG_USER,
  password: process.env.PG_PASSWORD,
  ssl: { rejectUnauthorized: false }
});

// ==========================================
// CONEXÃO MONGODB (AWS EC2)
// ==========================================
const mongoClient = new MongoClient(process.env.MONGO_URI);
let mongoDb;

async function conectarMongo() {
  await mongoClient.connect();
  mongoDb = mongoClient.db(process.env.MONGO_DB);

  // Índices únicos e validação de esquema no MongoDB (Parte 2)
  await mongoDb.collection("alunos").createIndex({ matricula: 1 }, { unique: true });
  await mongoDb.collection("alunos").createIndex({ cpf: 1 }, { unique: true });
  await mongoDb.collection("inscricoes").createIndex({ alunoId: 1, modalidadeId: 1 }, { unique: true });
}

// ==========================================
// ROTA DE STATUS DOS BANCOS
// ==========================================
app.get("/api/health", async (req, res) => {
  try {
    const pgCheck = await pgPool.query("SELECT NOW() AS hora");
    const mongoCount = await mongoDb.collection("alunos").countDocuments();
    res.json({
      status: "ok",
      postgresql: pgCheck.rows[0].hora,
      mongodb_alunos: mongoCount
    });
  } catch (err) {
    res.status(500).json({ status: "erro", detalhe: err.message });
  }
});

// ==========================================
// PARTE 1: CRUD POSTGRESQL (RDS)
// ==========================================
app.get("/api/pg/alunos", async (req, res) => {
  try {
    const { rows } = await pgPool.query("SELECT * FROM aluno ORDER BY nome");
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get("/api/pg/jogos", async (req, res) => {
  try {
    const jogosRes = await pgPool.query("SELECT * FROM jogo ORDER BY id");
    const modsRes = await pgPool.query("SELECT * FROM modalidade ORDER BY id");
    const jogos = jogosRes.rows.map(j => ({
      ...j,
      modalidades: modsRes.rows
        .filter(m => m.jogo_id === j.id)
        .map(m => ({
          id: m.id,
          nome: m.nome,
          vagasTotais: m.vagas_totais,
          vagasOcupadas: m.vagas_ocupadas
        }))
    }));
    res.json(jogos);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get("/api/pg/inscricoes", async (req, res) => {
  try {
    const sql = `
      SELECT i.id, TO_CHAR(i.data_inscricao, 'YYYY-MM-DD') AS data,
             i.aluno_id AS "alunoId", a.nome AS "alunoNome", a.matricula AS "alunoMatricula", a.curso AS "alunoCurso",
             j.id AS "jogoId", j.nome AS "jogoNome",
             i.modalidade_id AS "modalidadeId", m.nome AS "modalidadeNome",
             i.status, i.obs
      FROM inscricao i
      JOIN aluno a ON a.id = i.aluno_id
      JOIN modalidade m ON m.id = i.modalidade_id
      JOIN jogo j ON j.id = m.jogo_id
      ORDER BY i.data_inscricao DESC, i.id DESC
    `;
    const { rows } = await pgPool.query(sql);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post("/api/pg/inscricoes", async (req, res) => {
  const client = await pgPool.connect();
  try {
    const { alunoId, modalidadeId, obs } = req.body;
    await client.query("BEGIN");

    const alunoRes = await client.query("SELECT * FROM aluno WHERE id = $1", [alunoId]);
    if (alunoRes.rows.length === 0) throw new Error("Aluno não encontrado.");
    if (alunoRes.rows[0].status !== "regular") throw new Error("Aluno com matrícula trancada.");

    const modRes = await client.query("SELECT * FROM modalidade WHERE id = $1 FOR UPDATE", [modalidadeId]);
    if (modRes.rows.length === 0) throw new Error("Modalidade não encontrada.");
    if (modRes.rows[0].vagas_ocupadas >= modRes.rows[0].vagas_totais) throw new Error("Vagas esgotadas.");

    const id = `ins-${Date.now()}`;
    await client.query(
      "INSERT INTO inscricao (id, aluno_id, modalidade_id, status, obs) VALUES ($1, $2, $3, 'Confirmada', $4)",
      [id, alunoId, modalidadeId, obs || ""]
    );
    await client.query("UPDATE modalidade SET vagas_ocupadas = vagas_ocupadas + 1 WHERE id = $1", [modalidadeId]);

    await client.query("COMMIT");
    res.status(201).json({ id, mensagem: "Inscrição criada no PostgreSQL." });
  } catch (err) {
    await client.query("ROLLBACK");
    res.status(400).json({ erro: err.message });
  } finally {
    client.release();
  }
});

app.put("/api/pg/inscricoes/:id", async (req, res) => {
  try {
    const { obs, status } = req.body;
    const { rowCount } = await pgPool.query(
      "UPDATE inscricao SET obs = COALESCE($1, obs), status = COALESCE($2, status) WHERE id = $3",
      [obs, status, req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ erro: "Inscrição não encontrada." });
    res.json({ mensagem: "Inscrição atualizada no PostgreSQL." });
  } catch (err) {
    res.status(400).json({ erro: err.message });
  }
});

app.delete("/api/pg/inscricoes/:id", async (req, res) => {
  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");
    const insRes = await client.query("DELETE FROM inscricao WHERE id = $1 RETURNING modalidade_id", [req.params.id]);
    if (insRes.rows.length === 0) throw new Error("Inscrição não encontrada.");

    await client.query(
      "UPDATE modalidade SET vagas_ocupadas = GREATEST(vagas_ocupadas - 1, 0) WHERE id = $1",
      [insRes.rows[0].modalidade_id]
    );
    await client.query("COMMIT");
    res.json({ mensagem: "Inscrição cancelada no PostgreSQL." });
  } catch (err) {
    await client.query("ROLLBACK");
    res.status(400).json({ erro: err.message });
  } finally {
    client.release();
  }
});

// ==========================================
// PARTE 2: CRUD MONGODB (EC2)
// ==========================================
app.get("/api/mongo/alunos", async (req, res) => {
  try {
    const docs = await mongoDb.collection("alunos").find().sort({ nome: 1 }).toArray();
    res.json(docs.map(d => ({ ...d, id: d._id })));
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get("/api/mongo/jogos", async (req, res) => {
  try {
    const docs = await mongoDb.collection("jogos").find().sort({ _id: 1 }).toArray();
    res.json(docs.map(d => ({ ...d, id: d._id })));
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get("/api/mongo/inscricoes", async (req, res) => {
  try {
    const docs = await mongoDb.collection("inscricoes").find().sort({ data: -1 }).toArray();
    res.json(docs.map(d => ({ ...d, id: d._id })));
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post("/api/mongo/inscricoes", async (req, res) => {
  try {
    const { alunoId, jogoId, modalidadeId, obs } = req.body;
    const aluno = await mongoDb.collection("alunos").findOne({ _id: alunoId });
    if (!aluno) return res.status(404).json({ erro: "Aluno não encontrado." });
    if (aluno.status !== "regular") return res.status(400).json({ erro: "Aluno com matrícula trancada." });

    const jogo = await mongoDb.collection("jogos").findOne({ _id: jogoId });
    if (!jogo) return res.status(404).json({ erro: "Jogo não encontrado." });
    const mod = jogo.modalidades.find(m => m.id === modalidadeId);
    if (!mod) return res.status(404).json({ erro: "Modalidade não encontrada." });
    if (mod.vagasOcupadas >= mod.vagasTotais) return res.status(400).json({ erro: "Vagas esgotadas." });

    const nova = {
      _id: `ins-${Date.now()}`,
      data: new Date().toISOString().split("T")[0],
      alunoId: aluno._id,
      alunoNome: aluno.nome,
      alunoMatricula: aluno.matricula,
      alunoCurso: aluno.curso,
      jogoId: jogo._id,
      jogoNome: jogo.nome,
      modalidadeId: mod.id,
      modalidadeNome: mod.nome,
      status: "Confirmada",
      obs: (obs || "").trim()
    };

    await mongoDb.collection("inscricoes").insertOne(nova);
    await mongoDb.collection("jogos").updateOne(
      { _id: jogoId, "modalidades.id": modalidadeId },
      { $inc: { "modalidades.$.vagasOcupadas": 1 } }
    );

    res.status(201).json({ ...nova, id: nova._id });
  } catch (err) {
    res.status(400).json({ erro: err.message });
  }
});

app.put("/api/mongo/inscricoes/:id", async (req, res) => {
  try {
    const { obs, status } = req.body;
    const update = {};
    if (obs !== undefined) update.obs = obs;
    if (status !== undefined) update.status = status;

    const result = await mongoDb.collection("inscricoes").updateOne({ _id: req.params.id }, { $set: update });
    if (result.matchedCount === 0) return res.status(404).json({ erro: "Inscrição não encontrada." });
    res.json({ mensagem: "Inscrição atualizada no MongoDB." });
  } catch (err) {
    res.status(400).json({ erro: err.message });
  }
});

app.delete("/api/mongo/inscricoes/:id", async (req, res) => {
  try {
    const ins = await mongoDb.collection("inscricoes").findOne({ _id: req.params.id });
    if (!ins) return res.status(404).json({ erro: "Inscrição não encontrada." });

    await mongoDb.collection("inscricoes").deleteOne({ _id: req.params.id });
    await mongoDb.collection("jogos").updateOne(
      { _id: ins.jogoId, "modalidades.id": ins.modalidadeId },
      { $inc: { "modalidades.$.vagasOcupadas": -1 } }
    );
    res.json({ mensagem: "Inscrição cancelada no MongoDB." });
  } catch (err) {
    res.status(400).json({ erro: err.message });
  }
});

// ==========================================
// INICIALIZAÇÃO DO SERVIDOR
// ==========================================
const PORT = process.env.PORT || 3000;
conectarMongo()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Servidor rodando em http://localhost:${PORT}`);
      console.log(`Teste de saúde dos bancos: http://localhost:${PORT}/api/health`);
    });
  })
  .catch(err => {
    console.error("Erro ao conectar no MongoDB:", err.message);
    process.exit(1);
  });