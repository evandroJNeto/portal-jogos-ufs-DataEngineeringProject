# 🏆 Portal Jogos — Engenharia de Dados & Data Warehouse

Projeto de Engenharia de Dados desenvolvido para a integração, tratamento e carregamento (ETL) de dados acadêmicos e esportivos do **Portal de Jogos** em um Data Warehouse analítico, utilizando **Apache Hop**, **PostgreSQL**, **MongoDB** e arquivos **CSV**.

---

## 🏗️ Arquitetura do Projeto

O fluxo de dados integra múltiplas fontes heterogêneas em um modelo dimensional (**Star Schema**) hospedado no PostgreSQL (`pg_dw`):

```text
Fontes de Dados                 ETL (Apache Hop)                   Data Warehouse (pg_dw)
┌──────────────────────┐       ┌──────────────────────────┐       ┌─────────────────────────┐
│ PostgreSQL (origem)  │──┐    │                          │       │ Dimensões:              │
├──────────────────────┤  ├───▶│ 01_carga_dimensoes.hpl   │──────▶│ • dim_aluno             │
│ MongoDB              │──┤    │ 02_carga_fato.hpl        │       │ • dim_jogo              │
├──────────────────────┤  │    │ Workflow (.hwf)          │──────▶│ • dim_modalidade        │
│ Arquivos CSV         │──┘    │                          │       │ • dim_tempo             │
└──────────────────────┘       └──────────────────────────┘       │                         │
                                                                  │ Fato:                   │
                                                                  │ • fato_inscricao /      │
                                                                  │   fato_participacao     │
                                                                  └─────────────────────────┘
```

---

## 📁 Estrutura de Pastas

```text
Project-Data-Enginering/
├── etl/
│   ├── 01_carga_dimensoes.hpl   # Pipeline de extração e carga das tabelas dimensão
│   └── 02_carga_fato.hpl        # Pipeline de integração transacional e carga da tabela fato
├── app.js                       # Aplicação / scripts auxiliares
├── server.js                    # Servidor backend da aplicação
├── index.html                   # Interface web do Portal de Jogos
├── style.css                    # Estilização da interface
├── package.json                 # Dependências Node.js
└── README.md                    # Documentação do projeto
```

---

## 📊 Modelo Dimensional (Data Warehouse)

O Data Warehouse (`pg_dw`) está estruturado em esquema estrela (**Star Schema**) com 4 tabelas de dimensão e 1 tabela fato:

### Tabelas de Dimensão (`01_carga_dimensoes.hpl`)

| Tabela | Descrição | Principais Colunas |
| :--- | :--- | :--- |
| **`dim_aluno`** | Dados cadastrais dos estudantes com tratamento de nulos via `COALESCE` para garantir integridade `NOT NULL` | `sk_aluno`, `id_aluno_origem`, `matricula`, `nome`, `curso`, `semestre`, `status_matricula`, `atestado_valido`, `fonte_origem` |
| **`dim_jogo`** | Informações dos eventos e edições dos jogos | `sk_jogo`, `id_jogo_origem`, `nome`, `sigla`, `periodo`, `local_evento`, `status_jogo` |
| **`dim_modalidade`** | Modalidades esportivas e métricas de capacidade | `sk_modalidade`, `id_modalidade_origem`, `nome`, `categoria`, `vagas`, `taxa_ocupacao_pct` |
| **`dim_tempo`** | Calendário completo de 2026 gerado automaticamente via `generate_series` (`YYYYMMDD`) | `sk_tempo`, `data_completa`, `ano`, `semestre`, `trimestre`, `mes`, `dia`, `dia_semana` |

### Tabela Fato (`02_carga_fato.hpl`)

* **`fato_inscricao` / `fato_participacao`**: Consolida os eventos transacionais provenientes do PostgreSQL, MongoDB e CSV, realizando o lookup das chaves substitutas (`sk_aluno`, `sk_jogo`, `sk_modalidade`, `sk_tempo`) e armazenando as métricas quantitativas.

---

## ⚙️ Como Executar o ETL

### Pré-requisitos
* **Apache Hop** (v2.20.0 ou superior)
* **PostgreSQL** (instâncias `pg_origem` e `pg_dw` configuradas nas conexões do Hop)
* **MongoDB** e arquivos **CSV** de origem configurados no ambiente

### Passo a Passo
1. Abra o **Apache Hop GUI** e carregue o projeto apontando para a pasta raiz deste repositório.
2. Verifique as conexões de banco de dados (`pg_origem` e `pg_dw`) na aba **Metadados → Conexão de Banco de Dados**.
3. Abra o pipeline `etl/01_carga_dimensoes.hpl` e clique em **Executar (▶)** para popular e atualizar as 4 dimensões no Data Warehouse.
4. Execute o pipeline `etl/02_carga_fato.hpl` (ou o Workflow orquestrador `.hwf`) para carregar a tabela fato.

---

## 👥 Equipe

* **Evandro José dos Santos Neto**
* **Gustavo de Jesus Rodrigues**
* **Igor Kawã Ribeiro de Jesus**

Desenvolvido pela equipe da disciplina de Engenharia de Dados.
