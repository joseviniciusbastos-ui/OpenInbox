// Marca do Sirius (a estrela). O arquivo fica em public/sirius-logo.png.
export function LogoMark({ size = 28 }: { size?: number }) {
  return <img src="/sirius-logo.png" width={size} height={size} alt="" aria-hidden="true" className="shrink-0 rounded-[22%]" />;
}

// Nome do produto na tela: se a instância ainda se chama "OpenInbox" (padrão de fábrica), aparece o nome do Sirius.
export const brandName = (name?: string | null): string => (!name || name === 'OpenInbox' ? 'Sirius E-mail' : name);

export function Logo({ name = 'Sirius E-mail' }: { name?: string }) {
  return (
    <div className="flex items-center gap-2">
      <LogoMark />
      <span className="font-[family-name:var(--f-display)] text-[15px] font-extrabold tracking-tight text-fg">{name}</span>
    </div>
  );
}
