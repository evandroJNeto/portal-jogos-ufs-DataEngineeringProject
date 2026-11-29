require("dotenv").config();
const fs = require("fs");
const { MongoClient } = require("mongodb");

(async () => {
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  const docs = await client.db(process.env.MONGO_DB).collection("inscricoes").find({}).toArray();
  const header = "id_inscricao_origem,id_aluno_origem,id_jogo_origem,id_modalidade_origem,data_str,status_inscricao\n";
  const rows = docs.map(d => [
    d._id.toString(),
    d.alunoId,
    d.jogoId,
    d.modalidadeId,
    d.data,
    d.status || "Confirmada"
  ].join(",")).join("\n");
  fs.writeFileSync("etl/inscricoes_mongo.csv", header + rows + "\n", "utf8");
  console.log("Exportadas", docs.length, "inscrições do MongoDB para etl/inscricoes_mongo.csv");
  await client.close();
})();
