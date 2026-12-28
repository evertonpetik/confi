-- Estrutura do espelho Firestore → BigQuery (dataset `confi`).
--
-- Para cada coleção espelhada:
--   <tabela>_raw_changelog  uma linha por alteração de documento, gravada pelas
--                           Cloud Functions bq* (functions/index.js) e pelo
--                           scripts/bigquery-backfill.js
--   <tabela>_raw_latest     view com o estado atual de cada documento
--                           (última linha por document_path; excluídos somem)
--
-- Rodar uma vez (é seguro repetir):
--   bq query --use_legacy_sql=false --location=US < docs/bigquery/setup.sql

-- fazendas/{fazendaId}
CREATE TABLE IF NOT EXISTS `confi-5c988.confi.fazendas_raw_changelog` (
  timestamp TIMESTAMP NOT NULL, -- instante da alteração no Firestore
  event_id STRING,
  document_path STRING NOT NULL, -- ex.: fazendas/abc/lotes/xyz
  operation STRING NOT NULL, -- CREATE | UPDATE | DELETE | IMPORT (backfill)
  data STRING -- documento em JSON; nulo no DELETE
);

CREATE OR REPLACE VIEW `confi-5c988.confi.fazendas_raw_latest` AS
SELECT document_path, timestamp, operation, data
FROM `confi-5c988.confi.fazendas_raw_changelog`
QUALIFY ROW_NUMBER() OVER (PARTITION BY document_path ORDER BY timestamp DESC) = 1
  AND operation != 'DELETE';

-- fazendas/{fazendaId}/lotes/{loteId}
CREATE TABLE IF NOT EXISTS `confi-5c988.confi.lotes_raw_changelog`
LIKE `confi-5c988.confi.fazendas_raw_changelog`;

CREATE OR REPLACE VIEW `confi-5c988.confi.lotes_raw_latest` AS
SELECT document_path, timestamp, operation, data
FROM `confi-5c988.confi.lotes_raw_changelog`
QUALIFY ROW_NUMBER() OVER (PARTITION BY document_path ORDER BY timestamp DESC) = 1
  AND operation != 'DELETE';

-- fazendas/{fazendaId}/lotes/{loteId}/movimentacoes/{movimentacaoId}
CREATE TABLE IF NOT EXISTS `confi-5c988.confi.lotes_movimentacoes_raw_changelog`
LIKE `confi-5c988.confi.fazendas_raw_changelog`;

CREATE OR REPLACE VIEW `confi-5c988.confi.lotes_movimentacoes_raw_latest` AS
SELECT document_path, timestamp, operation, data
FROM `confi-5c988.confi.lotes_movimentacoes_raw_changelog`
QUALIFY ROW_NUMBER() OVER (PARTITION BY document_path ORDER BY timestamp DESC) = 1
  AND operation != 'DELETE';

-- fazendas/{fazendaId}/historicoMapaTrato/{roteiroId}_{data}
CREATE TABLE IF NOT EXISTS `confi-5c988.confi.historico_mapa_trato_raw_changelog`
LIKE `confi-5c988.confi.fazendas_raw_changelog`;

CREATE OR REPLACE VIEW `confi-5c988.confi.historico_mapa_trato_raw_latest` AS
SELECT document_path, timestamp, operation, data
FROM `confi-5c988.confi.historico_mapa_trato_raw_changelog`
QUALIFY ROW_NUMBER() OVER (PARTITION BY document_path ORDER BY timestamp DESC) = 1
  AND operation != 'DELETE';

-- fazendas/{fazendaId}/boitel/{loteId}
CREATE TABLE IF NOT EXISTS `confi-5c988.confi.boitel_raw_changelog`
LIKE `confi-5c988.confi.fazendas_raw_changelog`;

CREATE OR REPLACE VIEW `confi-5c988.confi.boitel_raw_latest` AS
SELECT document_path, timestamp, operation, data
FROM `confi-5c988.confi.boitel_raw_changelog`
QUALIFY ROW_NUMBER() OVER (PARTITION BY document_path ORDER BY timestamp DESC) = 1
  AND operation != 'DELETE';

-- fazendas/{fazendaId}/boitel/{loteId}/recebimentos/{recebimentoId}
CREATE TABLE IF NOT EXISTS `confi-5c988.confi.boitel_recebimentos_raw_changelog`
LIKE `confi-5c988.confi.fazendas_raw_changelog`;

CREATE OR REPLACE VIEW `confi-5c988.confi.boitel_recebimentos_raw_latest` AS
SELECT document_path, timestamp, operation, data
FROM `confi-5c988.confi.boitel_recebimentos_raw_changelog`
QUALIFY ROW_NUMBER() OVER (PARTITION BY document_path ORDER BY timestamp DESC) = 1
  AND operation != 'DELETE';

-- fazendas/{fazendaId}/parametros/{parametroId}
CREATE TABLE IF NOT EXISTS `confi-5c988.confi.parametros_raw_changelog`
LIKE `confi-5c988.confi.fazendas_raw_changelog`;

CREATE OR REPLACE VIEW `confi-5c988.confi.parametros_raw_latest` AS
SELECT document_path, timestamp, operation, data
FROM `confi-5c988.confi.parametros_raw_changelog`
QUALIFY ROW_NUMBER() OVER (PARTITION BY document_path ORDER BY timestamp DESC) = 1
  AND operation != 'DELETE';

-- fazendas/{fazendaId}/lotes/{loteId}/leituras/{leituraId}
CREATE TABLE IF NOT EXISTS `confi-5c988.confi.lotes_leituras_raw_changelog`
LIKE `confi-5c988.confi.fazendas_raw_changelog`;

CREATE OR REPLACE VIEW `confi-5c988.confi.lotes_leituras_raw_latest` AS
SELECT document_path, timestamp, operation, data
FROM `confi-5c988.confi.lotes_leituras_raw_changelog`
QUALIFY ROW_NUMBER() OVER (PARTITION BY document_path ORDER BY timestamp DESC) = 1
  AND operation != 'DELETE';

-- fazendas/{fazendaId}/roteiros/{roteiroId}
CREATE TABLE IF NOT EXISTS `confi-5c988.confi.roteiros_raw_changelog`
LIKE `confi-5c988.confi.fazendas_raw_changelog`;

CREATE OR REPLACE VIEW `confi-5c988.confi.roteiros_raw_latest` AS
SELECT document_path, timestamp, operation, data
FROM `confi-5c988.confi.roteiros_raw_changelog`
QUALIFY ROW_NUMBER() OVER (PARTITION BY document_path ORDER BY timestamp DESC) = 1
  AND operation != 'DELETE';
