-- ============================================================================
-- CONSULTAS ANALÍTICAS (OLAP) — DATA WAREHOUSE PORTAL DE JOGOS DA UFS (pg_dw)
-- ============================================================================
-- Colunas das dimensões validadas a partir do pipeline etl/01_carga_dimensoes.hpl:
--   dim_aluno      (sk_aluno, id_aluno_origem, matricula, nome, curso, semestre,
--                   status_matricula, atestado_valido, fonte_origem)
--   dim_jogo       (sk_jogo, id_jogo_origem, nome_jogo, sigla, periodo,
--                   local_evento, status_jogo)
--   dim_modalidade (sk_modalidade, id_modalidade_origem, nome_modalidade,
--                   vagas_totais, vagas_ocupadas, taxa_ocupacao_pct)
--   dim_tempo      (sk_tempo, data_completa, ano, semestre_ano, trimestre,
--                   mes, nome_mes, dia, dia_semana)
--
-- NOTA: Caso a tabela fato no pg_dw tenha sido criada como "fato_participacao"
-- ou com nomes de colunas diferentes (ex.: status_inscricao, fonte_origem),
-- basta ajustar os identificadores da tabela fato abaixo.
-- ============================================================================


-- 1. Total de inscrições por curso e modalidade (Drill-down)
SELECT
    a.curso,
    m.nome_modalidade,
    COUNT(*) AS total_inscricoes
FROM fato_inscricao f
JOIN dim_aluno a      ON a.sk_aluno = f.sk_aluno
JOIN dim_modalidade m ON m.sk_modalidade = f.sk_modalidade
GROUP BY a.curso, m.nome_modalidade
ORDER BY total_inscricoes DESC, a.curso ASC;


-- 2. Evolução temporal das inscrições em 2026 por semestre e mês (Roll-up temporal)
SELECT
    t.ano,
    t.semestre_ano,
    t.mes,
    t.nome_mes,
    COUNT(*) AS total_inscricoes
FROM fato_inscricao f
JOIN dim_tempo t ON t.sk_tempo = f.sk_tempo
GROUP BY t.ano, t.semestre_ano, t.mes, t.nome_mes
ORDER BY t.ano, t.mes;


-- 3. Ranking de modalidades por volume de inscritos e taxa de ocupação
SELECT
    m.nome_modalidade,
    m.vagas_totais,
    m.vagas_ocupadas,
    m.taxa_ocupacao_pct,
    COUNT(f.sk_modalidade) AS inscricoes_consolidadas_dw
FROM dim_modalidade m
LEFT JOIN fato_inscricao f ON f.sk_modalidade = m.sk_modalidade
GROUP BY
    m.nome_modalidade,
    m.vagas_totais,
    m.vagas_ocupadas,
    m.taxa_ocupacao_pct
ORDER BY m.taxa_ocupacao_pct DESC, inscricoes_consolidadas_dw DESC;


-- 4. Comparativo de volume por fonte de origem (PostgreSQL vs. MongoDB vs. CSV)
SELECT
    f.fonte_origem,
    COUNT(*) AS total_inscricoes,
    ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 2) AS percentual_total
FROM fato_inscricao f
GROUP BY f.fonte_origem
ORDER BY total_inscricoes DESC;


-- 5. Conformidade cadastral: inscrições por curso, status da matrícula e atestado médico
SELECT
    a.curso,
    a.status_matricula,
    CASE
        WHEN a.atestado_valido THEN 'Válido'
        ELSE 'Pendente/Vencido'
    END AS situacao_atestado,
    COUNT(*) AS total_inscricoes
FROM fato_inscricao f
JOIN dim_aluno a ON a.sk_aluno = f.sk_aluno
GROUP BY a.curso, a.status_matricula, a.atestado_valido
ORDER BY a.curso, total_inscricoes DESC;


-- 6. Participação por evento/jogo e local de realização
SELECT
    j.nome_jogo,
    j.sigla,
    j.local_evento,
    j.status_jogo,
    COUNT(*) AS total_inscricoes,
    COUNT(DISTINCT f.sk_aluno) AS atletas_unicos
FROM fato_inscricao f
JOIN dim_jogo j ON j.sk_jogo = f.sk_jogo
GROUP BY j.nome_jogo, j.sigla, j.local_evento, j.status_jogo
ORDER BY total_inscricoes DESC;


-- 7. Sazonalidade: distribuição de inscrições por trimestre e dia da semana
SELECT
    t.trimestre,
    t.dia_semana,
    COUNT(*) AS total_inscricoes
FROM fato_inscricao f
JOIN dim_tempo t ON t.sk_tempo = f.sk_tempo
GROUP BY t.trimestre, t.dia_semana
ORDER BY t.trimestre, total_inscricoes DESC;


-- 8. Cubo OLAP com ROLLUP: subtotais por jogo, curso e total geral
SELECT
    COALESCE(j.nome_jogo, '>>> TOTAL GERAL <<<') AS jogo,
    COALESCE(a.curso, '--- Subtotal do Jogo ---') AS curso,
    COUNT(*) AS total_inscricoes
FROM fato_inscricao f
JOIN dim_jogo j  ON j.sk_jogo = f.sk_jogo
JOIN dim_aluno a ON a.sk_aluno = f.sk_aluno
GROUP BY ROLLUP (j.nome_jogo, a.curso)
ORDER BY j.nome_jogo NULLS LAST, a.curso NULLS LAST;
