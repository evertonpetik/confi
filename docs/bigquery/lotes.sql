-- Lotes (iConfi) no BigQuery — fonte para o Power BI.
--
-- Uma linha por lote, com as colunas da antiga aba "Lotes" da planilha do
-- dashboard: produtor, status, recebimento e os custos de cobrança do boitel.
-- A coluna `lote` ("Lote N") é a mesma da view `relatorio_historico`, para
-- relacionar as duas no Power BI.
--
-- Mesmas regras do app:
--   modalidade            lote sem o campo é gado próprio (modalidadeDoLote)
--   custo_operacional     o do lote; sem ele, o parâmetro `custo_operacional`
--                         da fazenda (custoOperacionalDoLote)
--   custos do boitel e    só valem para lote de modalidade Boitel; zero nos
--   recebimento           demais (services/boitel.ts)
--   custo_boitel_acordado parcela do custo boitel, informativa: não entra na
--                         cobrança (utils/cobrancaBoitel.ts)
--
-- Retorna só a fazenda zumNVjjrlKxidHRPHjVv (filtro no CTE `lotes`); para outra
-- fazenda, troque o id ali — o espelho no BigQuery tem todas.
--
-- Lê as views *_raw_latest criadas por docs/bigquery/setup.sql.
--
-- Rodar (é seguro repetir) antes de docs/bigquery/relatorio-historico.sql, que
-- lê esta view:
--   bq query --use_legacy_sql=false --location=US < docs/bigquery/lotes.sql

CREATE OR REPLACE VIEW `confi-5c988.confi.lotes` AS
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
    IFNULL(CAST(SAFE_CAST(JSON_VALUE(data, '$.numero') AS FLOAT64) AS INT64), 0) AS lote_numero,
    IFNULL(JSON_VALUE(data, '$.produtor'), '') AS produtor,
    IFNULL(SAFE_CAST(JSON_VALUE(data, '$.ativo') AS BOOL), TRUE) AS ativo,
    IFNULL(JSON_VALUE(data, '$.modalidade') = 'boitel', FALSE) AS boitel,
    SAFE_CAST(JSON_VALUE(data, '$.custoOperacional') AS FLOAT64) AS custo_operacional
  FROM `confi-5c988.confi.lotes_raw_latest`
  WHERE STARTS_WITH(document_path, 'fazendas/zumNVjjrlKxidHRPHjVv/')
),

-- parâmetro `custo_operacional` da fazenda (R$/cab/dia)
custo_operacional_padrao AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/parametros/[^/]+$') AS fazenda_id,
    MAX(SAFE_CAST(JSON_VALUE(data, '$.valor') AS FLOAT64)) AS valor
  FROM `confi-5c988.confi.parametros_raw_latest`
  WHERE JSON_VALUE(data, '$.descricao') = 'custo_operacional'
  GROUP BY fazenda_id
),

boitel AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/boitel/[^/]+$') AS fazenda_id,
    REGEXP_EXTRACT(document_path, r'^fazendas/[^/]+/boitel/([^/]+)$') AS lote_id,
    SAFE_CAST(JSON_VALUE(data, '$.custoBoitel') AS FLOAT64) AS custo_boitel,
    SAFE_CAST(JSON_VALUE(data, '$.custoAdicionalDia') AS FLOAT64) AS custo_adicional_dia,
    SAFE_CAST(JSON_VALUE(data, '$.custoBoitelAcordado') AS FLOAT64) AS custo_boitel_acordado
  FROM `confi-5c988.confi.boitel_raw_latest`
),

recebimentos AS (
  SELECT
    REGEXP_EXTRACT(document_path, r'^fazendas/([^/]+)/boitel/[^/]+/recebimentos/[^/]+$') AS fazenda_id,
    REGEXP_EXTRACT(document_path, r'^fazendas/[^/]+/boitel/([^/]+)/recebimentos/[^/]+$') AS lote_id,
    SUM(IFNULL(SAFE_CAST(JSON_VALUE(data, '$.valor') AS FLOAT64), 0)) AS recebimento
  FROM `confi-5c988.confi.boitel_recebimentos_raw_latest`
  GROUP BY fazenda_id, lote_id
)

SELECT
  l.fazenda_id,
  f.fazenda_nome,
  l.lote_id,
  l.lote_numero,
  CONCAT('Lote ', CAST(l.lote_numero AS STRING)) AS lote,
  l.produtor,
  IF(l.ativo, 'Ativo', 'Inativo') AS status,
  IF(l.boitel, 'Boitel', 'Gado Próprio') AS modalidade,
  IF(l.boitel, IFNULL(r.recebimento, 0), 0) AS recebimento, -- total recebido (R$)
  CASE
    WHEN l.custo_operacional >= 0 THEN l.custo_operacional
    WHEN p.valor > 0 THEN p.valor
    ELSE 0
  END AS custo_operacional, -- R$/cab/dia
  IF(l.boitel AND b.custo_boitel > 0, b.custo_boitel, 0) AS custo_boitel, -- R$/cab/dia
  IF(l.boitel AND b.custo_adicional_dia > 0, b.custo_adicional_dia, 0) AS custo_adicional_dia, -- R$/dia do lote
  IF(l.boitel AND b.custo_boitel_acordado > 0, b.custo_boitel_acordado, 0) AS custo_boitel_acordado -- R$/cab/dia
FROM lotes AS l
LEFT JOIN fazendas AS f
  ON f.fazenda_id = l.fazenda_id
LEFT JOIN custo_operacional_padrao AS p
  ON p.fazenda_id = l.fazenda_id
LEFT JOIN boitel AS b
  ON b.fazenda_id = l.fazenda_id AND b.lote_id = l.lote_id
LEFT JOIN recebimentos AS r
  ON r.fazenda_id = l.fazenda_id AND r.lote_id = l.lote_id;
