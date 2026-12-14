import { Link, useLocation } from 'react-router-dom';
import { Lock, LogIn, UserPlus } from 'lucide-react';

const nextParam = (loc) => `?next=${encodeURIComponent(loc.pathname + loc.search)}`;

/** Lugar do preço em cards e no mapa para quem não entrou. */
export function LockedPrice({ compact }) {
  const loc = useLocation();
  return (
    <Link className={`locked-price${compact ? ' compact' : ''}`} to={`/entrar${nextParam(loc)}`} onClick={(e) => e.stopPropagation()}>
      <Lock size={13} /> {compact ? 'Ver valor' : 'Entre para ver o valor'}
    </Link>
  );
}

const WHAT = {
  valores: 'Valores, espelho de unidades e disponibilidade',
  plantas: 'Plantas e tipologias com valores',
  materiais: 'Tabelas de preços, books, memoriais e vídeos',
  comercial: 'Condições comerciais e promoções',
  preco: 'Valores e tabela de preços',
};

/** Bloco mostrado no lugar do conteúdo comercial. */
export function LockedPanel({ what = 'preco', count }) {
  const loc = useLocation();
  return (
    <div className="locked-panel">
      <span className="lp-ic"><Lock size={20} /></span>
      <h3>{WHAT[what] || WHAT.preco}</h3>
      <p>Conteúdo exclusivo para corretores cadastrados{count ? ` (${count} ${count === 1 ? 'item' : 'itens'} disponíveis)` : ''}. O cadastro é gratuito e liberado após aprovação da nossa equipe.</p>
      <div className="lp-actions">
        <Link className="btn btn-primary" to={`/cadastro${nextParam(loc)}`}><UserPlus size={16} /> Cadastre-se</Link>
        <Link className="btn" to={`/entrar${nextParam(loc)}`}><LogIn size={16} /> Já tenho cadastro</Link>
      </div>
    </div>
  );
}
