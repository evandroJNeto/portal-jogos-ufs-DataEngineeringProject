# 🏆 Portal de Jogos da UFS — Engenharia de Dados & Data Warehouse

Projeto completo de Engenharia de Dados desenvolvido para gerenciar inscrições esportivas universitárias (camada transacional **OLTP** em **PostgreSQL na AWS RDS** e **MongoDB na AWS EC2**), integrar fontes heterogêneas via **ETL no Apache Hop** e disponibilizar análises gerenciais (**OLAP**) em um **Data Warehouse** modelado em esquema estrela (**Star Schema**).

---

## 🏗️ Arquitetura do Projeto

O fluxo de dados integra múltiplas fontes heterogêneas em um modelo dimensional hospedado no PostgreSQL (`pg_dw`):

```text
Aplicação Web (Node.js)         Fontes de Dados                 ETL (Apache Hop)                   Data Warehouse (pg_dw)
┌────────────────────┐        ┌──────────────────────┐       ┌──────────────────────────┐       ┌─────────────────────────┐
│ Portal de Jogos    │───────▶│ PostgreSQL (AWS RDS) │──┐    │                          │       │ Dimensões:              │
│ (index.html +      │        ├──────────────────────┤  ├───▶│ 01_carga_dimensoes.hpl   │──────▶│ • dim_aluno             │
│  app.js +          │───────▶│ MongoDB (AWS EC2)    │──┤    │ 02_carga_fato.hpl        │       │ • dim_jogo              │
│  server.js)        │        ├──────────────────────┤  │    │ workflow_etl.hwf         │──────▶│ • dim_modalidade        │
└────────────────────┘        │ inscricoes_externas  │──┘    │                          │       │ • dim_tempo             │
                              │ (.csv externo)       │       └──────────────────────────┘       │                         │
                              └──────────────────────┘                                          │ Fato:                   │
                                                                                                │ • fato_inscricao        │
                                                                                                └────────────┬────────────┘
                                                                                                             │
                                                                                                             ▼
                                                                                                ┌─────────────────────────┐
                                                                                                │ Análises OLAP           │
                                                                                                │ (consultas_olap.sql)    │
                                                                                                └─────────────────────────┘
```

---

## 📁 Estrutura de Pastas

```text
Project-Data-Enginering/
├── docs/
│   └── documentacao_e_roteiro.md   # Dicionário de dados, arquitetura e roteiro de apresentação
├── etl/
│   ├── 01_carga_dimensoes.hpl      # Pipeline de extração e carga das 4 tabelas dimensão
│   ├── 02_carga_fato.hpl           # Pipeline de integração transacional e carga da tabela fato
│   └── workflow_etl.hwf            # Workflow orquestrador (Dimensões → Fato)
├── app.js                          # Lógica do frontend e alternância entre PostgreSQL e MongoDB
├── server.js                       # Servidor Node.js (Express) com rotas CRUD para RDS e EC2
├── index.html                      # Interface web do Portal de Jogos da UFS
├── style.css                       # Estilização da interface
├── inscricoes_externas.csv         # Base externa em CSV simulando inscrições presenciais
├── consultas_olap.sql              # 8 consultas analíticas OLAP sobre o Star Schema
├── .env.example                    # Modelo das variáveis de ambiente necessárias para rodar o backend
├── package.json                    # Dependências Node.js
└── README.md                       # Documentação geral do projeto
```

---

## 🚀 Como Executar a Aplicação Web (Partes 1 e 2 — OLTP)

### Pré-requisitos
* **Node.js** (v20 ou superior)
* Instâncias **PostgreSQL (AWS RDS)** e **MongoDB (AWS EC2)** ativas e acessíveis

### Passo a Passo
1. Instale as dependências do projeto:
   ```bash
   npm install
   ```
2. Copie o arquivo `.env.example` para `.env` na raiz do projeto e preencha com as credenciais reais da AWS (`PG_HOST`, `PG_PASSWORD`, `MONGO_URI`, etc.).
3. Inicie o servidor backend:
   ```bash
   node server.js
   ```
4. Acesse a interface no navegador em `http://localhost:3000`.
5. Para validar se ambos os bancos estão respondendo, acesse `http://localhost:3000/api/health`.

> Na barra superior da aplicação é possível alternar em tempo real entre **Parte 1 — PostgreSQL (AWS RDS)** e **Parte 2 — MongoDB (AWS EC2)**, executando operações completas de **Create, Read, Update e Delete (CRUD)** nas inscrições com controle de vagas.

---

## 📊 Modelo Dimensional (Data Warehouse)

O Data Warehouse (`pg_dw`) está estruturado em esquema estrela (**Star Schema**) com 4 tabelas de dimensão e 1 tabela fato:

### Tabelas de Dimensão (`etl/01_carga_dimensoes.hpl`)

| Tabela | Descrição | Principais Colunas |
| :--- | :--- | :--- |
| **`dim_aluno`** | Dados cadastrais dos estudantes com tratamento de nulos via `COALESCE` para garantir integridade `NOT NULL` | `sk_aluno`, `id_aluno_origem`, `matricula`, `nome`, `curso`, `semestre`, `status_matricula`, `atestado_valido`, `fonte_origem` |
| **`dim_jogo`** | Informações dos eventos e edições dos jogos universitários | `sk_jogo`, `id_jogo_origem`, `nome_jogo`, `sigla`, `periodo`, `local_evento`, `status_jogo` |
| **`dim_modalidade`** | Modalidades esportivas e métricas de capacidade e ocupação | `sk_modalidade`, `id_modalidade_origem`, `nome_modalidade`, `vagas_totais`, `vagas_ocupadas`, `taxa_ocupacao_pct` |
| **`dim_tempo`** | Calendário completo de 2026 gerado automaticamente via `generate_series` (`YYYYMMDD`) | `sk_tempo`, `data_completa`, `ano`, `semestre_ano`, `trimestre`, `mes`, `nome_mes`, `dia`, `dia_semana` |

### Tabela Fato (`etl/02_carga_fato.hpl`)

* **`fato_inscricao`**: Consolida os eventos transacionais provenientes do **PostgreSQL**, **MongoDB** e **`inscricoes_externas.csv`**, realizando o lookup das chaves substitutas (`sk_aluno`, `sk_jogo`, `sk_modalidade`, `sk_tempo`) para viabilizar as consultas analíticas.

---

## ⚙️ Como Executar o ETL (Apache Hop)

### Pré-requisitos
* **Apache Hop** (v2.20.0 ou superior) com **Java 17+**
* Conexões **`pg_origem`** e **`pg_dw`** configuradas nos metadados do Hop

### Passo a Passo
1. Abra o **Apache Hop GUI** e carregue o projeto apontando para a pasta raiz deste repositório.
2. Verifique as conexões de banco de dados (`pg_origem` e `pg_dw`) em **Metadados → Conexão de Banco de Dados**.
3. Para rodar o fluxo completo de uma só vez, abra `etl/workflow_etl.hwf` e clique em **Executar (▶)** — ele executa primeiro `01_carga_dimensoes.hpl` e, em seguida, `02_carga_fato.hpl`.
4. Caso queira rodar apenas as dimensões, execute diretamente `etl/01_carga_dimensoes.hpl`.

---

## 📈 Consultas Analíticas (OLAP)

O arquivo `consultas_olap.sql` reúne **8 consultas analíticas** prontas para execução no **pgAdmin 4** conectado ao `pg_dw`, cobrindo:
1. Total de inscrições por curso e modalidade (*Drill-down*)
2. Evolução temporal por semestre e mês em 2026 (*Roll-up*)
3. Ranking de modalidades por volume e taxa de ocupação
4. Comparativo de inscrições por fonte de origem (PostgreSQL vs. MongoDB vs. CSV)
5. Conformidade cadastral (status de matrícula e atestado médico por curso)
6. Participação e atletas únicos por evento e local
7. Sazonalidade por trimestre e dia da semana
8. Cubo analítico com `GROUP BY ROLLUP` (subtotais por jogo e total geral)

Mais detalhes técnicos e o roteiro de apresentação estão disponíveis em `docs/documentacao_e_roteiro.md`.

---

## 👥 Equipe

* **Evandro José dos Santos Neto**
* **Gustavo de Jesus Rodrigues**
* **Igor Kawã Ribeiro de Jesus**

Desenvolvido pela equipe da disciplina de Engenharia de Dados — UFS.