import BankLogo from './BankLogo';

// Selinho do banco no canto de um icone (ex.: o de uma transacao), para listas
// que misturam varios bancos. O nome fica no title e no rotulo de acessibilidade.
export default function BankBadge({ bank }) {
  if (!bank) return null;
  return (
    <span className="bank-badge" title={bank.name} role="img" aria-label={bank.name}>
      <BankLogo bank={bank} size={15} className="acct-logo" />
    </span>
  );
}
