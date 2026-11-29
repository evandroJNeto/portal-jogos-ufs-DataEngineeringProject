# 🏆 Portal de Jogos da UFS — Dicionário de Dados e Roteiro de Apresentação

**Disciplina:** Engenharia de Dados — Universidade Federal de Sergipe (UFS)
**Equipe:** Evandro José dos Santos Neto - Gustavo de Jesus Rodrigues - Igor Kawã Ribeiro de Jesus

> **Nota sobre a origem das informações.** Este documento foi montado a partir de `server.js`, `app.js`, `index.html`, `consultas_olap.sql` e `README.md`. Os arquivos `.hpl`/`.hwf` do Apache Hop, o DDL dos bancos e o `inscricoes_externas.csv` não estavam disponíveis. Por isso, **tipos de dados, tamanhos e restrições marcados com 🔎 são inferidos** a partir do código e devem ser conferidos contra o DDL real antes da entrega.

---

## Sumário

1. [Visão geral e arquitetura](#1-visão-geral-e-arquitetura)
2. [Dicionário de dados — camada OLTP (PostgreSQL / RDS)](#2-dicionário-de-dados--camada-oltp-postgresql--aws-rds)
3. [Dicionário de dados — camada OLTP (MongoDB / EC2)](#3-dicionário-de-dados--camada-oltp-mongodb--aws-ec2)
4. [Dicionário de dados — fonte externa (CSV)](#4-dicionário-de-dados--fonte-externa-csv)
5. [Dicionário de dados — Data Warehouse (`pg_dw`)](#5-dicionário-de-dados--data-warehouse-pg_dw)
6. [Mapeamento origem → destino (ETL)](#6-mapeamento-origem--destino-etl)
7. [API REST](#7-api-rest-serverjs)
8. [Regras de negócio](#8-regras-de-negócio)
9. [Catálogo das consultas OLAP](#9-catálogo-das-consultas-olap)
10. [Pontos de atenção e inconsistências](#10-pontos-de-atenção-e-inconsistências-identificadas)
11. [Roteiro de apresentação](#11-roteiro-de-apresentação)
12. [Roteiro da demonstração ao vivo](#12-roteiro-da-demonstração-ao-vivo)
13. [Perguntas prováveis da banca](#13-perguntas-prováveis-da-banca)

---

## 1. Visão geral e arquitetura

O projeto gerencia **inscrições de alunos em jogos universitários**. Ele possui três camadas:

| Camada | Tecnologia | Função |
| :--- | :--- | :--- |
| **Aplicação (OLTP)** | Node.js + Express, HTML/CSS/JS | CRUD de inscrições com controle de vagas |
| **Persistência transacional** | PostgreSQL (AWS RDS) e MongoDB (AWS EC2) | Duas implementações equivalentes, alternáveis em tempo real na interface |
| **Integração (ETL)** | Apache Hop | Extrai PostgreSQL, MongoDB e CSV; carrega o DW |
| **Analítica (OLAP)** | PostgreSQL (`pg_dw`), Star Schema | 4 dimensões + 1 fato, consultadas por `consultas_olap.sql` |

```text
Portal Web ──► PostgreSQL (RDS) ──┐
           ──► MongoDB (EC2)   ──┼──► Apache Hop ──► pg_dw (Star Schema) ──► Consultas OLAP
inscricoes_externas.csv ─────────┘
```

---

## 2. Dicionário de dados — camada OLTP (PostgreSQL / AWS RDS)

Banco acessado via `pg.Pool` com SSL. Variáveis: `PG_HOST`, `PG_PORT`, `PG_DATABASE`, `PG_USER`, `PG_PASSWORD`.

### 2.1 Relacionamentos

```text
jogo (1) ───< (N) modalidade (1) ───< (N) inscricao (N) >─── (1) aluno
```

### 2.2 Tabela `aluno`

Cadastro de estudantes aptos (ou não) a participar.

| Coluna | Tipo 🔎 | Nulo | Chave | Descrição | Exemplo / Domínio |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `id` | VARCHAR | Não | PK | Identificador do aluno | `al-001` |
| `nome` | VARCHAR | Não | | Nome completo | `Maria da Silva` |
| `matricula` | VARCHAR | Não | UK | Matrícula acadêmica (usada em busca textual) | `202600001` |
| `cpf` | VARCHAR | Não | UK | CPF (usado na busca da interface) | `123.456.789-00` |
| `curso` | VARCHAR | Não | | Curso de graduação | `Ciência da Computação`, `Medicina`, `Educação Física`, `Engenharia Civil`, `Direito`, `Administração` |
| `semestre` | INTEGER | Não | | Semestre cursado | `1` a `10` |
| `email` | VARCHAR | Sim | | E-mail institucional | `maria@academico.ufs.br` |
| `status` | VARCHAR | Não | | Situação da matrícula | `regular` \| `trancado` |
| `atestado_valido` | BOOLEAN | Não | | Atestado médico em dia | `true` / `false` |

### 2.2 Tabela `jogo`

Edições/torneios dos jogos universitários.

| Coluna | Tipo 🔎 | Nulo | Chave | Descrição | Exemplo / Domínio |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `id` | VARCHAR | Não | PK | Identificador do jogo | `jogo-01` |
| `nome` | VARCHAR | Não | | Nome do torneio | `Jogos Universitários da UFS` |
| `sigla` | VARCHAR | Não | | Sigla do evento | `JUFS` |
| `periodo` | VARCHAR | Não | | Período de realização (texto livre) | `10/03 a 20/03/2026` |
| `local` | VARCHAR | Não | | Local do evento | `Ginásio do DEF` |
| `status` | VARCHAR | Não | | Situação das inscrições | `aberto` \| `encerrado` |

### 2.3 Tabela `modalidade`

Modalidades esportivas de cada jogo, com controle de vagas.

| Coluna | Tipo 🔎 | Nulo | Chave | Descrição | Exemplo / Domínio |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `id` | VARCHAR | Não | PK | Identificador da modalidade | `mod-01` |
| `jogo_id` | VARCHAR | Não | FK → `jogo.id` | Jogo ao qual pertence | `jogo-01` |
| `nome` | VARCHAR | Não | | Nome da modalidade | `Futsal Masculino` |
| `vagas_totais` | INTEGER | Não | | Capacidade total | `20` |
| `vagas_ocupadas` | INTEGER | Não | | Vagas já preenchidas (mantida pela aplicação) | `0` ≤ valor ≤ `vagas_totais` |

### 2.4 Tabela `inscricao`

Fato transacional: vínculo aluno × modalidade.

| Coluna | Tipo 🔎 | Nulo | Chave | Descrição | Exemplo / Domínio |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `id` | VARCHAR | Não | PK | Gerado como `ins-<timestamp ms>` | `ins-1764400000000` |
| `aluno_id` | VARCHAR | Não | FK → `aluno.id` | Aluno inscrito | `al-001` |
| `modalidade_id` | VARCHAR | Não | FK → `modalidade.id` | Modalidade escolhida | `mod-01` |
| `data_inscricao` | DATE / TIMESTAMP | Não | | Data da inscrição (default no banco; a API a retorna como `YYYY-MM-DD`) | `2026-03-05` |
| `status` | VARCHAR | Não | | Situação da inscrição | `Confirmada` (valor atribuído na criação) |
| `obs` | VARCHAR / TEXT | Sim | | Observações livres (ex.: número da camisa) | `Camisa 10, titular` |

---

## 3. Dicionário de dados — camada OLTP (MongoDB / AWS EC2)

Banco definido por `MONGO_DB`, conexão por `MONGO_URI`. Diferente do modelo relacional, **as modalidades ficam embutidas no documento de `jogos`** e as inscrições são **desnormalizadas** (guardam cópia dos nomes).

### 3.1 Coleção `alunos`

| Campo | Tipo BSON | Obrigatório | Índice | Descrição |
| :--- | :--- | :---: | :---: | :--- |
| `_id` | String | Sim | PK | Identificador do aluno (exposto como `id` na API) |
| `nome` | String | Sim | | Nome completo |
| `matricula` | String | Sim | **Único** | Matrícula |
| `cpf` | String | Sim | **Único** | CPF |
| `curso` | String | Sim | | Curso |
| `semestre` | Int32 | Sim | | Semestre |
| `email` | String | Não | | E-mail |
| `status` | String | Sim | | `regular` \| `trancado` |
| `atestadoValido` | Boolean | Sim | | Atestado médico válido (camelCase, ao contrário do `atestado_valido` do PostgreSQL) |

### 3.2 Coleção `jogos`

| Campo | Tipo BSON | Obrigatório | Descrição |
| :--- | :--- | :---: | :--- |
| `_id` | String | Sim | Identificador do jogo |
| `nome` | String | Sim | Nome do torneio |
| `sigla` | String | Sim | Sigla |
| `periodo` | String | Sim | Período |
| `local` | String | Sim | Local |
| `status` | String | Sim | `aberto` \| `encerrado` |
| `modalidades` | Array\<Object\> | Sim | Modalidades embutidas (ver abaixo) |

**Subdocumento `modalidades[]`**

| Campo | Tipo BSON | Descrição |
| :--- | :--- | :--- |
| `id` | String | Identificador da modalidade |
| `nome` | String | Nome |
| `vagasTotais` | Int32 | Capacidade |
| `vagasOcupadas` | Int32 | Vagas ocupadas (atualizada com `$inc` posicional) |

### 3.3 Coleção `inscricoes`

| Campo | Tipo BSON | Obrigatório | Índice | Descrição |
| :--- | :--- | :---: | :---: | :--- |
| `_id` | String | Sim | PK | `ins-<timestamp ms>` |
| `data` | String (`YYYY-MM-DD`) | Sim | | Data da inscrição |
| `alunoId` | String | Sim | **Único composto** (`alunoId` + `modalidadeId`) | Referência ao aluno |
| `alunoNome` | String | Sim | | Cópia do nome (desnormalizado) |
| `alunoMatricula` | String | Sim | | Cópia da matrícula |
| `alunoCurso` | String | Sim | | Cópia do curso |
| `jogoId` | String | Sim | | Referência ao jogo |
| `jogoNome` | String | Sim | | Cópia do nome do jogo |
| `modalidadeId` | String | Sim | **Único composto** | Referência à modalidade |
| `modalidadeNome` | String | Sim | | Cópia do nome da modalidade |
| `status` | String | Sim | | `Confirmada` |
| `obs` | String | Não | | Observações (texto com `trim`) |

---

## 4. Dicionário de dados — fonte externa (CSV)

**Arquivo:** `inscricoes_externas.csv` — simula inscrições presenciais feitas fora do portal.

> ⚠️ O arquivo não estava disponível para análise. Preencha a tabela abaixo com o cabeçalho real do CSV.

| Coluna do CSV | Tipo | Descrição | Mapeado para (DW) |
| :--- | :--- | :--- | :--- |
| *(a preencher)* | | | `fato_inscricao.sk_aluno` (via `matricula`) |
| *(a preencher)* | | | `fato_inscricao.sk_modalidade` |
| *(a preencher)* | | | `fato_inscricao.sk_tempo` (via data) |

---

## 5. Dicionário de dados — Data Warehouse (`pg_dw`)

Modelo **Star Schema**: 4 dimensões e 1 fato. Colunas das dimensões conforme `consultas_olap.sql` e `README.md`.

```text
                    dim_tempo
                        │
 dim_aluno ──── fato_inscricao ──── dim_modalidade
                        │
                     dim_jogo
```

### 5.1 `dim_aluno`

| Coluna | Tipo 🔎 | Nulo | Chave | Descrição |
| :--- | :--- | :---: | :---: | :--- |
| `sk_aluno` | SERIAL / INTEGER | Não | **PK (surrogate)** | Chave substituta |
| `id_aluno_origem` | VARCHAR | Não | Chave natural | ID no sistema de origem |
| `matricula` | VARCHAR | Não | | Matrícula |
| `nome` | VARCHAR | Não | | Nome |
| `curso` | VARCHAR | Não | | Curso (tratado com `COALESCE`) |
| `semestre` | INTEGER | Não | | Semestre |
| `status_matricula` | VARCHAR | Não | | `regular` \| `trancado` |
| `atestado_valido` | BOOLEAN | Não | | Atestado médico válido |
| `fonte_origem` | VARCHAR | Não | | `PostgreSQL`, `MongoDB` ou `CSV` |

### 5.2 `dim_jogo`

| Coluna | Tipo 🔎 | Nulo | Chave | Descrição |
| :--- | :--- | :---: | :---: | :--- |
| `sk_jogo` | SERIAL / INTEGER | Não | **PK (surrogate)** | Chave substituta |
| `id_jogo_origem` | VARCHAR | Não | Chave natural | ID no sistema de origem |
| `nome_jogo` | VARCHAR | Não | | Nome do torneio |
| `sigla` | VARCHAR | Não | | Sigla |
| `periodo` | VARCHAR | Não | | Período |
| `local_evento` | VARCHAR | Não | | Local de realização |
| `status_jogo` | VARCHAR | Não | | `aberto` \| `encerrado` |

### 5.3 `dim_modalidade`

| Coluna | Tipo 🔎 | Nulo | Chave | Descrição |
| :--- | :--- | :---: | :---: | :--- |
| `sk_modalidade` | SERIAL / INTEGER | Não | **PK (surrogate)** | Chave substituta |
| `id_modalidade_origem` | VARCHAR | Não | Chave natural | ID no sistema de origem |
| `nome_modalidade` | VARCHAR | Não | | Nome da modalidade |
| `vagas_totais` | INTEGER | Não | | Capacidade |
| `vagas_ocupadas` | INTEGER | Não | | Vagas ocupadas no momento da carga |
| `taxa_ocupacao_pct` | NUMERIC(5,2) | Não | | `vagas_ocupadas / vagas_totais × 100` (derivada) |

### 5.4 `dim_tempo`

Calendário completo de **2026**, gerado por `generate_series`. A chave segue o formato `YYYYMMDD` (ex.: `20260305`).

| Coluna | Tipo 🔎 | Nulo | Chave | Descrição | Exemplo |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `sk_tempo` | INTEGER | Não | **PK** | Data no formato `YYYYMMDD` | `20260305` |
| `data_completa` | DATE | Não | | Data | `2026-03-05` |
| `ano` | INTEGER | Não | | Ano | `2026` |
| `semestre_ano` | INTEGER | Não | | Semestre do ano | `1` ou `2` |
| `trimestre` | INTEGER | Não | | Trimestre | `1` a `4` |
| `mes` | INTEGER | Não | | Número do mês | `1` a `12` |
| `nome_mes` | VARCHAR | Não | | Nome do mês | `Março` |
| `dia` | INTEGER | Não | | Dia do mês | `1` a `31` |
| `dia_semana` | VARCHAR | Não | | Dia da semana | `Quinta-feira` |

### 5.5 `fato_inscricao`

**Granularidade:** uma linha por inscrição de um aluno em uma modalidade de um jogo, em uma data.
**Medida:** contagem de inscrições (`COUNT(*)`). Não há medida numérica aditiva além da contagem (*factless fact table*).

| Coluna | Tipo 🔎 | Nulo | Chave | Descrição |
| :--- | :--- | :---: | :---: | :--- |
| `sk_aluno` | INTEGER | Não | FK → `dim_aluno` | Aluno |
| `sk_jogo` | INTEGER | Não | FK → `dim_jogo` | Jogo |
| `sk_modalidade` | INTEGER | Não | FK → `dim_modalidade` | Modalidade |
| `sk_tempo` | INTEGER | Não | FK → `dim_tempo` | Data da inscrição |
| `fonte_dados` | VARCHAR | Não | | Origem do registro: PostgreSQL, MongoDB ou CSV (usado na consulta 4) |

> Ver [seção 10](#10-pontos-de-atenção-e-inconsistências-identificadas) sobre o nome dessa coluna e o possível campo `status_inscricao`.

---

## 6. Mapeamento origem → destino (ETL)

Pipelines do Apache Hop (`etl/`), orquestrados por `workflow_etl.hwf` (Dimensões → Fato).

| Pipeline | Entrada | Saída |
| :--- | :--- | :--- |
| `01_carga_dimensoes.hpl` | `pg_origem` (aluno, jogo, modalidade) + `generate_series` | `dim_aluno`, `dim_jogo`, `dim_modalidade`, `dim_tempo` |
| `02_carga_fato.hpl` | PostgreSQL + MongoDB + `inscricoes_externas.csv` | `fato_inscricao` |

| Origem (PostgreSQL) | Origem (MongoDB) | Destino (DW) | Transformação |
| :--- | :--- | :--- | :--- |
| `aluno.id` | `alunos._id` | `dim_aluno.id_aluno_origem` | Cópia |
| `aluno.status` | `alunos.status` | `dim_aluno.status_matricula` | Renomeação |
| `aluno.atestado_valido` | `alunos.atestadoValido` | `dim_aluno.atestado_valido` | Padronização de nome |
| `aluno.curso` | `alunos.curso` | `dim_aluno.curso` | `COALESCE` para evitar nulos |
| `jogo.local` | `jogos.local` | `dim_jogo.local_evento` | Renomeação |
| `jogo.status` | `jogos.status` | `dim_jogo.status_jogo` | Renomeação |
| `modalidade.nome` | `jogos.modalidades[].nome` | `dim_modalidade.nome_modalidade` | Achatamento do array no Mongo |
| `modalidade.vagas_ocupadas / vagas_totais` | `vagasOcupadas / vagasTotais` | `dim_modalidade.taxa_ocupacao_pct` | Cálculo percentual |
| `inscricao.data_inscricao` | `inscricoes.data` | `fato_inscricao.sk_tempo` | Conversão para `YYYYMMDD` + lookup |
| `inscricao.aluno_id` | `inscricoes.alunoId` | `fato_inscricao.sk_aluno` | Lookup na `dim_aluno` |
| `inscricao.modalidade_id` | `inscricoes.modalidadeId` | `fato_inscricao.sk_modalidade` | Lookup na `dim_modalidade` |
| — | `inscricoes.jogoId` | `fato_inscricao.sk_jogo` | Lookup na `dim_jogo` |
| (constante por fluxo) | (constante por fluxo) | `fato_inscricao.fonte_dados` | Rótulo da fonte |

---

## 7. API REST (`server.js`)

Base: `http://localhost:3000`. A interface alterna entre `/api/pg/...` e `/api/mongo/...`.

| Método | Rota | Descrição | Sucesso | Erros |
| :--- | :--- | :--- | :---: | :--- |
| GET | `/api/health` | Testa PostgreSQL (`NOW()`) e MongoDB (contagem de alunos) | 200 | 500 |
| GET | `/api/{pg\|mongo}/alunos` | Lista alunos ordenados por nome | 200 | 500 |
| GET | `/api/{pg\|mongo}/jogos` | Lista jogos com modalidades | 200 | 500 |
| GET | `/api/{pg\|mongo}/inscricoes` | Lista inscrições (mais recentes primeiro) | 200 | 500 |
| POST | `/api/{pg\|mongo}/inscricoes` | Cria inscrição. Body: `alunoId`, `modalidadeId`, `obs` (+ `jogoId` no Mongo) | 201 | 400 / 404 |
| PUT | `/api/{pg\|mongo}/inscricoes/:id` | Atualiza `obs` e/ou `status` | 200 | 400 / 404 |
| DELETE | `/api/{pg\|mongo}/inscricoes/:id` | Cancela e devolve a vaga | 200 | 400 / 404 |

---

## 8. Regras de negócio

| # | Regra | Onde é aplicada |
| :-: | :--- | :--- |
| RN01 | Somente alunos com `status = 'regular'` podem se inscrever. | API (PG e Mongo) e botão desabilitado na interface |
| RN02 | Não é possível inscrever em modalidade com `vagas_ocupadas >= vagas_totais`. | API; opção `[LOTADO]` desabilitada no select |
| RN03 | Um aluno não pode se inscrever duas vezes na mesma modalidade. | Índice único composto no Mongo; (confirmar constraint no PG) |
| RN04 | Criar inscrição incrementa `vagas_ocupadas`; cancelar decrementa (mínimo 0). | API |
| RN05 | No PostgreSQL a criação e o cancelamento são **transações** (`BEGIN/COMMIT/ROLLBACK`), com `SELECT … FOR UPDATE` na modalidade para evitar *overbooking* concorrente. | `server.js` |
| RN06 | Somente jogos com `status = 'aberto'` aparecem para nova inscrição. | Interface |
| RN07 | Atestado médico inválido **não bloqueia**, apenas exibe alerta. | Interface |
| RN08 | `matricula` e `cpf` são únicos por aluno. | Índices únicos (Mongo) |

---

## 9. Catálogo das consultas OLAP

Arquivo `consultas_olap.sql`, executado no pgAdmin 4 conectado ao `pg_dw`.

| # | Pergunta de negócio | Tabelas | Técnica OLAP |
| :-: | :--- | :--- | :--- |
| 1 | Quantas inscrições por curso e modalidade? | fato, `dim_aluno`, `dim_modalidade` | Drill-down |
| 2 | Como evoluem as inscrições por semestre e mês? | fato, `dim_tempo` | Roll-up temporal |
| 3 | Quais modalidades têm maior ocupação? | `dim_modalidade`, fato | Ranking (LEFT JOIN) |
| 4 | Qual o peso de cada fonte de dados? | fato | Janela `SUM() OVER ()` |
| 5 | Como está a conformidade cadastral por curso? | fato, `dim_aluno` | Agrupamento multidimensional |
| 6 | Qual a participação por jogo e local? | fato, `dim_jogo` | `COUNT(DISTINCT)` |
| 7 | Há sazonalidade por trimestre e dia da semana? | fato, `dim_tempo` | Slice/Dice |
| 8 | Subtotais por jogo, curso e total geral | fato, `dim_jogo`, `dim_aluno` | `GROUP BY ROLLUP` |

---

## 10. Pontos de atenção e inconsistências identificadas

Itens detectados durante a leitura do código, bons para tratar antes da apresentação.

|  #  | Observação                                                                                                        | Sugestão                                                                                            |
| :-: | :---------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
|  1  | `consultas_olap.sql` usa `f.fonte_dados`, mas o comentário do cabeçalho cita `fonte_origem` e `status_inscricao`. | Conferir o DDL real da `fato_inscricao` e padronizar o nome.                                        |
|  2  | Nomes de campos diferem entre bancos (`atestado_valido` × `atestadoValido`, `vagas_totais` × `vagasTotais`).      | O `app.js` já normaliza `atestadoValido`; o ETL precisa tratar ambos.                               |
|  3  | `dim_tempo` cobre apenas 2026; inscrições fora desse ano ficariam sem `sk_tempo`.                                 | Documentar a limitação ou ampliar o intervalo.                                                      |
|  4  | A consulta 2 menciona "em 2026" no título, mas não filtra por ano.                                                | Adicionar `WHERE t.ano = 2026` se desejado.                                                         |
|  5  | IDs de inscrição são `ins-${Date.now()}`; duas requisições no mesmo milissegundo colidiriam.                      | Usar UUID ou `SERIAL`.                                                                              |
|  6  | Os dados do aluno são injetados no HTML via `innerHTML` sem escape.                                               | Escapar o conteúdo (risco de XSS).                                                                  |
|  7  | `rejectUnauthorized: false` no SSL do PostgreSQL desativa a validação do certificado.                             | Usar o certificado da AWS RDS em produção.                                                          |
|  8  | No Mongo, a criação da inscrição e o `$inc` de vagas não estão em transação.                                      | Usar sessão transacional ou operação atômica condicional (`vagasOcupadas < vagasTotais` no filtro). |
|  9  | Rotas PG ignoram `jogoId` enviado pelo front; a validação depende só da modalidade.                               | Validar coerência jogo × modalidade.                                                                |
| 10  | `.env` contém credenciais AWS.                                                                                    | Garantir que está no `.gitignore` e nunca expor `.env` no repositório.                              |

---

## 11. Roteiro de apresentação

**Duração:** 10 minutos + 5 de perguntas.
**Divisão :** Evandro (contexto, OLTP), Gustavo (ETL/DW), Igor (OLAP e conclusão). Ajuste conforme a participação real de cada um.

| Bloco | Tempo | Responsável | Conteúdo |
| :--- | :---: | :--- | :--- |
| 1. Abertura | 1 min | Evandro | Apresentação da equipe e do tema |
| 2. Problema e objetivo | 2 min | Evandro | Dor e solução |
| 3. Arquitetura | 2 min | Evandro | Visão geral do fluxo |
| 4. Aplicação OLTP | 4 min | Evandro | Demo e regras de negócio |
| 5. ETL com Apache Hop | 3 min | Gustavo | Pipelines e workflow |
| 6. Data Warehouse | 3 min | Gustavo | Star Schema |
| 7. Análises OLAP | 4 min | Igor | Consultas e insights |
| 8. Conclusão | 1 min | Igor | Resultados e próximos passos |

### Bloco 1 — Abertura (1 min)

> "Bom tarde, professor. Somos Evandro, Gustavo e Igor e vamos apresentar o nosso projeto **O portal de Jogos Universitários da UFS**, um projeto de engenharia de dados que vai do cadastro de inscrições até a análise gerencial em um Data Warehouse."

### Bloco 2 — Problema e objetivo (2 min)

**Pontos-chave:**
- Inscrições em jogos universitários envolvem **muitas regras**: matrícula regular, atestado médico, limite de vagas por modalidade.
- Os dados ficam espalhados: o portal usa dois bancos e há inscrições presenciais registradas em planilha CSV.
- A gestão precisa responder perguntas como *"quais cursos mais participam?"* e *"quais modalidades estão lotando?"*.

> "Nosso objetivo foi construir **um sistema transacional confiável** e **um Data Warehouse integrado**, que unifique todas as fontes e permita análise."

### Bloco 3 — Arquitetura (2 min)

**Mostrar** o diagrama da [seção 1](#1-visão-geral-e-arquitetura).

**Pontos-chave:**
- Camada **OLTP**: Node.js/Express + PostgreSQL no **AWS RDS** (Parte 1) e MongoDB no **AWS EC2** (Parte 2).
- Camada de **integração**: Apache Hop lê PostgreSQL, MongoDB e CSV.
- Camada **analítica**: PostgreSQL `pg_dw` em Star Schema, consultado via SQL.

> "Usamos dois paradigmas, relacional e documento, para comparar as abordagens e mostrar que o ETL consegue integrá-los."

### Bloco 4 — Aplicação OLTP (4 min)

**Pontos-chave:**
- Interface com 3 abas: consulta de alunos, jogos e modalidades, inscrições realizadas.
- Barra superior permite **alternar PostgreSQL ↔ MongoDB em tempo real**.
- CRUD completo, com regras RN01 a RN08 (ver [seção 8](#8-regras-de-negócio)).
- No PostgreSQL: **transações** e `FOR UPDATE` evitam overbooking. No MongoDB: índices únicos e `$inc` posicional.

> "A mesma tela funciona com os dois bancos, porque a API expõe rotas equivalentes. O front só troca o prefixo `/api/pg` por `/api/mongo`."

➡️ Seguir o [roteiro da demonstração](#12-roteiro-da-demonstração-ao-vivo).

### Bloco 5 — ETL com Apache Hop (3 min)

**Pontos-chave:**
- `01_carga_dimensoes.hpl`: carrega as 4 dimensões. `dim_tempo` é gerada por `generate_series` e `dim_aluno` usa `COALESCE` para garantir `NOT NULL`.
- `02_carga_fato.hpl`: junta as **três fontes**, faz *lookup* das chaves substitutas e grava `fato_inscricao`.
- `workflow_etl.hwf`: garante a ordem **dimensões → fato**.

> "A ordem importa: a fato depende das chaves substitutas das dimensões. Por isso o workflow executa primeiro as dimensões."

**Mostrar:** o workflow no Hop GUI, com os pipelines em verde.

### Bloco 6 — Data Warehouse (3 min)

**Pontos-chave:**
- Esquema estrela: 4 dimensões (`dim_aluno`, `dim_jogo`, `dim_modalidade`, `dim_tempo`) e 1 fato (`fato_inscricao`).
- **Chaves substitutas** (`sk_*`) desacoplam o DW dos IDs de origem, que têm formatos diferentes em PG e Mongo.
- `taxa_ocupacao_pct` é uma métrica derivada, calculada na carga.
- Granularidade da fato: **uma inscrição por aluno, modalidade e data**.

> "Escolhemos o Star Schema por ser simples e muito eficiente para agregações com poucos joins."

### Bloco 7 — Análises OLAP (4 min)

Escolha 3 ou 4 consultas para mostrar ao vivo no pgAdmin:

| Consulta | O que mostrar |
| :-: | :--- |
| **1** | Cursos e modalidades mais procurados (drill-down) |
| **4** | Percentual de cada fonte de dados, evidenciando a integração |
| **5** | Conformidade: quantos inscritos estão com atestado pendente |
| **8** | `ROLLUP` com subtotais e total geral |

> "O `ROLLUP` entrega, em uma única consulta, o total por jogo e curso, o subtotal de cada jogo e o total geral. É o equivalente a um cubo OLAP simplificado."

### Bloco 8 — Conclusão (1 min)

**Resultados:**
- Sistema OLTP funcional em dois SGBDs na nuvem.
- ETL que integra três fontes heterogêneas.
- DW dimensional com 8 consultas analíticas.

**Próximos passos:**
- Ampliar `dim_tempo` para vários anos e criar dimensão de **modalidade × jogo** mais completa.
- Agendar o ETL (carga incremental) e adicionar *dashboards* (Metabase/Power BI).
- Reforçar segurança (SSL validado, escape de HTML) e transações no MongoDB.

> "Obrigado! Ficamos à disposição para perguntas."

---

## 12. Roteiro da demonstração ao vivo

### Pré-requisitos (fazer antes de apresentar)

- [ ] `.env` preenchido e `npm install` executado
- [ ] RDS e EC2 acessíveis (testar com `/api/health`)
- [ ] ETL já executado pelo menos uma vez (DW populado)
- [ ] pgAdmin 4 aberto em `pg_dw` com `consultas_olap.sql` carregado
- [ ] Apache Hop aberto no `workflow_etl.hwf`

### Passo a passo

| # | Ação | Resultado esperado |
| :-: | :--- | :--- |
| 1 | `node server.js` e abrir `http://localhost:3000/api/health` | JSON com `status: "ok"`, hora do PostgreSQL e contagem de alunos do Mongo |
| 2 | Abrir `http://localhost:3000`, aba **Consultar Alunos** | Cards de alunos com status e atestado |
| 3 | Filtrar por curso e buscar por nome/matrícula/CPF | Lista filtrada |
| 4 | Aba **Jogos e Modalidades** | Vagas ocupadas/totais por modalidade |
| 5 | Clicar em **+ Nova Inscrição** com um aluno **trancado** | Aviso vermelho: matrícula trancada |
| 6 | Inscrever um aluno **regular** em uma modalidade | Redireciona para a aba de inscrições, contador +1 |
| 7 | Voltar à aba **Jogos** | `vagasOcupadas` incrementada em 1 |
| 8 | **Editar Obs** na inscrição | Observação atualizada |
| 9 | **Cancelar** a inscrição | Linha removida, vaga devolvida |
| 10 | Alternar para **MongoDB (EC2)** na barra superior | Mesma tela, dados do Mongo |
| 11 | Repetir a inscrição no Mongo e tentar inscrever o mesmo aluno na mesma modalidade | Erro por índice único |
| 12 | Hop GUI: executar `workflow_etl.hwf` | Dimensões e fato executados com sucesso |
| 13 | pgAdmin: rodar consultas 1, 4, 5 e 8 | Tabelas de resultado |

> 💡 **Plano B:** deixe prints das telas e dos resultados das consultas no slide, caso a conexão com a AWS falhe durante a apresentação.

---

## 13. Perguntas prováveis da banca

| Pergunta | Resposta sugerida |
| :--- | :--- |
| **Por que dois bancos (PG e Mongo)?** | Para comparar o modelo relacional e o de documentos e demonstrar integração de fontes heterogêneas via ETL. |
| **Por que chaves substitutas no DW?** | As origens têm IDs em formatos diferentes. A chave substituta isola o DW de mudanças na origem e acelera os joins. |
| **Como evitam overbooking?** | No PG, transação com `SELECT … FOR UPDATE` na modalidade. No Mongo, verificação antes do `$inc` (ponto de melhoria: tornar atômico). |
| **Por que Star Schema e não Snowflake?** | Menos joins, consultas mais simples e rápidas, sem necessidade de normalização adicional para este volume. |
| **Qual a granularidade da fato?** | Uma inscrição de um aluno em uma modalidade de um jogo em uma data. |
| **A fato tem medidas?** | É uma *factless fact table*: a medida é a contagem de eventos. A ocupação é atributo de `dim_modalidade`. |
| **O ETL é incremental?** | Não, a carga atual é completa. Evolução futura: carga incremental por data de inscrição. |
| **O que acontece com datas fora de 2026?** | Ficariam sem correspondência em `dim_tempo`. Ampliar o `generate_series` resolve. |
| **Como tratam nulos?** | `COALESCE` em `dim_aluno` para respeitar `NOT NULL`. |
| **Qual a segurança das credenciais?** | Variáveis em `.env` (fora do Git). Melhoria: validar certificado SSL do RDS. |
| **Como o ETL lida com `atestadoValido` vs `atestado_valido`?** | Padroniza para `atestado_valido` na `dim_aluno`. |

---

*Documento gerado para o projeto **Project-Data-Enginering** (UFS). Revise os itens marcados com 🔎 e a seção 4 antes da entrega final.*
