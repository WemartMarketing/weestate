-- Corrige 6 empreendimentos que o geocodificador tinha posto fora da capital
-- (Sorocaba, Franca e Mogi das Cruzes). Rode uma vez no phpMyAdmin: banco wemart86_weestate → aba SQL.
-- Pode rodar de novo sem problema.
UPDATE developments SET lat = -23.6625487, lng = -46.6771255 WHERE slug IN ('mais-interlagos-refugio', 'mais-interlagos-reserva');
UPDATE developments SET lat = -23.6915761, lng = -46.6787175 WHERE slug IN ('mundo-park-aurora', 'mundo-park-solis');
UPDATE developments SET lat = -23.6273277, lng = -46.6092730 WHERE slug IN ('raizes-das-merces-marques-de-lages', 'raizes-das-merces-romao-puigari');
