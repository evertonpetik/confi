-- Relatório Histórico (iConfi) no BigQuery — fonte para o Power BI.
--
-- Reproduz src/services/relatorioHistoricoLotes.ts (buscarRelatorioHistoricoLotes):
-- uma linha por lote × dia de historicoMapaTrato, com as mesmas regras de
-- quantidade, consumo por cabeça, faturamento e evolução de peso.
-- Retorna só a fazenda zumNVjjrlKxidHRPHjVv (filtro no CTE `historico`); para
-- outra fazenda, troque o id ali — o espelho no BigQuery tem todas.
--
-- Lê as views *_raw_latest criadas por docs/bigquery/setup.sql e a view `lotes`
-- (docs/bigquery/lotes.sql), de onde vêm as colunas do lote no fim da lista:
-- produtor, status, modalidade e os custos de cobrança do boitel. Elas se
-- repetem em todas as linhas do lote; `recebimento_lote` é o total recebido do
-- lote e não pode ser somado entre os dias (use a view `lotes` ou MAX).
--
-- Rodar (é seguro repetir), depois de docs/bigquery/lotes.sql:
--   bq query --use_legacy_sql=false --location=US < docs/bigquery/relatorio-historico.sql

CREATE OR REPLACE VIEW `confi-5c988.confi.relatorio_historico` AS
WITH
fazendas AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)$') AS fazenda_id,
    JSON_VALUE(data, '$.nome') AS fazenda_nome
  FROM `confi-5c988.confi.fazendas_raw_latest`
),

lotes AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/lotes/[^/]+$') AS fazenda_id,
    REGEXP_EXTRACT(document_path, r'^fazendas/[^/]+/lotes/([^/]+)$') AS lote_id,
    IFNULL(CAST(SAFE_CAST(JSON_VALUE(data, '$.numero') AS FLOAT64) AS INT64), 0) AS lote_numero
  FROM `confi-5c988.confi.lotes_raw_latest`
),

movimentacoes AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/lotes/[^/]+/movimentacoes/[^/]+$') AS fazenda_id,
    REGEXP_EXTRACT(document_path, r'^fazendas/[^/]+/lotes/([^/]+)/movimentacoes/[^/]+$') AS lote_id,
    JSON_VALUE(data, '$.evento') AS evento,
    JSON_VALUE(data, '$.data') AS data, -- yyyy-mm-dd
    IFNULL(SAFE_CAST(JSON_VALUE(data, '$.quantidade') AS FLOAT64), 0) AS quantidade,
    IFNULL(SAFE_CAST(JSON_VALUE(data, '$.pesoMedio') AS FLOAT64), 0) AS peso_medio
  FROM `confi-5c988.confi.lotes_movimentacoes_raw_latest`
),

-- calcularPesoMedioInicial: média das entradas ponderada pela quantidade
peso_entrada AS (
  SELECT
    fazenda_id,
    lote_id,
    IF(SUM(quantidade) > 0, SUM(quantidade * peso_medio) / SUM(quantidade), 0) AS peso_entrada
  FROM movimentacoes
  WHERE evento = 'Entrada'
  GROUP BY fazenda_id, lote_id
),

historico AS (
  SELECT
    document_path,
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/historicoMapaTrato/[^/]+$') AS fazenda_id,
    JSON_VALUE(data, '$.data') AS data, -- yyyy-mm-dd
    JSON_VALUE(data, '$.dietaNome') AS dieta_nome,
    JSON_QUERY_ARRAY(data, '$.msPorLote') AS ms_por_lote,
    JSON_QUERY_ARRAY(data, '$.custoPorLote') AS custo_por_lote
  FROM `confi-5c988.confi.historico_mapa_trato_raw_latest`
  WHERE STARTS_WITH(document_path, 'fazendas/zumNVjjrlKxidHRPHjVv/')
    AND IFNULL(JSON_VALUE(data, '$.data'), '') != ''
),

-- msPorLote[] aberto em linhas; se o lote repetir no documento, vale o primeiro
ms AS (
  SELECT
    h.document_path,
    JSON_VALUE(e, '$.loteId') AS lote_id,
    JSON_VALUE(e, '$.dieta') AS dieta, -- só no histórico migrado da planilha
    SAFE_CAST(JSON_VALUE(e, '$.totalMO') AS FLOAT64) AS total_mo,
    SAFE_CAST(JSON_VALUE(e, '$.previsto') AS FLOAT64) AS previsto,
    SAFE_CAST(JSON_VALUE(e, '$.totalMS') AS FLOAT64) AS total_ms,
    SAFE_CAST(JSON_VALUE(e, '$.cmsRealizado') AS FLOAT64) AS cms_realizado,
    SAFE_CAST(JSON_VALUE(e, '$.gmdReal') AS FLOAT64) AS gmd_real
  FROM historico AS h, UNNEST(h.ms_por_lote) AS e WITH OFFSET AS pos
  WHERE IFNULL(JSON_VALUE(e, '$.loteId'), '') != ''
  QUALIFY ROW_NUMBER() OVER (
    PARTITION BY h.document_path, JSON_VALUE(e, '$.loteId') ORDER BY pos
  ) = 1
),

custo AS (
  SELECT
    h.document_path,
    JSON_VALUE(e, '$.loteId') AS lote_id,
    SAFE_CAST(JSON_VALUE(e, '$.custo') AS FLOAT64) AS custo
  FROM historico AS h, UNNEST(h.custo_por_lote) AS e WITH OFFSET AS pos
  WHERE IFNULL(JSON_VALUE(e, '$.loteId'), '') != ''
  QUALIFY ROW_NUMBER() OVER (
    PARTITION BY h.document_path, JSON_VALUE(e, '$.loteId') ORDER BY pos
  ) = 1
),

-- um registro por documento × lote presente em msPorLote ou custoPorLote
entradas AS (
  SELECT
    h.fazenda_id,
    document_path,
    lote_id,
    h.data,
    COALESCE(NULLIF(ms.dieta, ''), NULLIF(h.dieta_nome, ''), '-') AS dieta,
    ms.total_mo,
    ms.previsto,
    ms.total_ms,
    ms.cms_realizado,
    ms.gmd_real,
    custo.custo
  FROM ms
  FULL JOIN custo USING (document_path, lote_id)
  JOIN historico AS h USING (document_path)
),

-- cabeças no dia: entradas − saídas com data ≤ dia
quantidades AS (
  SELECT
    e.document_path,
    e.lote_id,
    SUM(IF(m.evento = 'Entrada', m.quantidade, -m.quantidade)) AS quantidade
  FROM entradas AS e
  JOIN movimentacoes AS m
    ON m.fazenda_id = e.fazenda_id AND m.lote_id = e.lote_id
  WHERE m.data IS NULL OR m.data <= e.data
  GROUP BY e.document_path, e.lote_id
)

SELECT
  e.fazenda_id,
  f.fazenda_nome,
  e.lote_id,
  l.lote_numero,
  CONCAT('Lote ', CAST(l.lote_numero AS STRING)) AS lote,
  SAFE.PARSE_DATE('%Y-%m-%d', e.data) AS data,
  IFNULL(q.quantidade, 0) AS quantidade,
  e.dieta,
  -- fração (0,0235 = 2,35 %), como no .xlsx exportado; formatar como percentual
  IFNULL(e.cms_realizado, 0) / 100 AS cms_pct_pv,
  IFNULL(e.gmd_real, 0) AS gmd_calculado,
  IF(q.quantidade > 0, IFNULL(e.total_ms, 0) / q.quantidade, 0) AS consumo_ms, -- kg MS / cab
  IF(q.quantidade > 0, IFNULL(e.previsto, 0) / q.quantidade, 0) AS consumo_previsto_mo, -- kg MO / cab
  IF(q.quantidade > 0, IFNULL(e.total_mo, 0) / q.quantidade, 0) AS consumo_realizado_mo, -- kg MO / cab
  IFNULL(e.custo, 0) AS faturamento, -- custo do dia (R$)
  -- peso de entrada + soma dos gmdReal > 0 até o dia
  IFNULL(p.peso_entrada, 0) + SUM(IF(e.gmd_real > 0, e.gmd_real, 0)) OVER (
    PARTITION BY e.fazenda_id, e.lote_id
    ORDER BY e.data, e.document_path
    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
  ) AS evolucao_peso,
  -- dados do lote (view `lotes`), iguais em todas as linhas do lote
  c.produtor,
  c.status,
  c.modalidade,
  c.custo_operacional, -- R$/cab/dia
  c.custo_boitel, -- R$/cab/dia
  c.custo_adicional_dia, -- R$/dia do lote inteiro
  c.custo_boitel_acordado, -- R$/cab/dia; parcela do custo boitel, fora da cobrança
  c.recebimento AS recebimento_lote -- total recebido do lote (R$); não somar entre os dias
FROM entradas AS e
JOIN lotes AS l
  ON l.fazenda_id = e.fazenda_id AND l.lote_id = e.lote_id
LEFT JOIN `confi-5c988.confi.lotes` AS c
  ON c.fazenda_id = e.fazenda_id AND c.lote_id = e.lote_id
LEFT JOIN fazendas AS f
  ON f.fazenda_id = e.fazenda_id
LEFT JOIN peso_entrada AS p
  ON p.fazenda_id = e.fazenda_id AND p.lote_id = e.lote_id
LEFT JOIN quantidades AS q
  ON q.document_path = e.document_path AND q.lote_id = e.lote_id;
