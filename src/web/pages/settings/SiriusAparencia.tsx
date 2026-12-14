import { useState } from 'react';
import { applyAparencia, loadAparencia, saveAparencia, type SiriusAparencia } from '../../lib/sirius-aparencia';
import { applyTheme, type Theme } from '../../lib/theme';
import { cn, storageGet, storageSet } from '../../lib/utils';
import { Card, CardHeader } from '../../components/ui/misc';
import { Field } from '../../components/ui/form';

// As mesmas escolhas da janela "Personalizar o painel" do Sirius (cor, texto, letra, contraste, animações), guardadas neste navegador.
// Quando se abre o e-mail pelo botão do painel, as escolhas do painel chegam aqui sozinhas.
const CORES: [string, string, string][] = [
  ['', 'Azul', '#1d5fd1'], ['verde', 'Verde', '#1b6b45'], ['turquesa', 'Turquesa', '#0e7c86'], ['ceu', 'Céu', '#0369a1'], ['indigo', 'Índigo', '#4338ca'],
  ['roxo', 'Roxo', '#6b46c1'], ['rosa', 'Rosa', '#be185d'], ['vinho', 'Vinho', '#9b2c4b'], ['vermelho', 'Vermelho', '#b42318'], ['laranja', 'Laranja', '#b45309'],
  ['marrom', 'Marrom', '#7c4a21'], ['oliva', 'Oliva', '#4d6b1f'], ['dourado', 'Dourado', '#8a5a00'], ['grafite', 'Grafite', '#3b4656'],
];

function Opcoes({ rotulo, valor, opcoes, onChange }: { rotulo: string; valor: string; opcoes: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-2">
      {opcoes.map(([v, nome]) => (
        <button
          key={v || 'padrao'}
          type="button"
          aria-pressed={valor === v}
          onClick={() => onChange(v)}
          className={cn(
            'min-h-[44px] rounded-lg border-2 px-3.5 text-[14px] font-bold',
            valor === v ? 'border-primary bg-primary-soft text-fg' : 'border-border bg-surface text-fg hover:border-primary',
          )}
        >
          {nome}
        </button>
      ))}
    </div>
  );
}

export function SiriusAparenciaCard() {
  const [a, setA] = useState<SiriusAparencia>(() => loadAparencia());
  const [tema, setTema] = useState<Theme>(() => storageGet<Theme>('oi.theme', 'system'));
  const muda = (patch: Partial<SiriusAparencia>) => {
    const novo = { ...a, ...patch };
    for (const k of Object.keys(novo) as (keyof SiriusAparencia)[]) if (!novo[k]) delete novo[k];
    setA(novo);
    saveAparencia(novo);
    applyAparencia(novo);
  };
  const mudaTema = (t: Theme) => {
    setTema(t);
    storageSet('oi.theme', t);
    applyTheme(t);
  };
  return (
    <Card>
      <CardHeader title="Aparência do Sirius" description="As mesmas escolhas da personalização do painel. Valem só neste navegador." />
      <div className="space-y-5 p-5">
        <Field label="Modo">
          <Opcoes
            rotulo="Modo"
            valor={tema}
            onChange={(v) => mudaTema(v as Theme)}
            opcoes={[['system', 'Automático'], ['light', 'Claro'], ['dark', 'Noturno']]}
          />
        </Field>
        <Field label="Cor de destaque">
          <div role="group" aria-label="Cor de destaque" className="flex flex-wrap gap-2">
            {CORES.map(([v, nome, hex]) => {
              const on = !a.corp && (a.cor ?? '') === v;
              return (
                <button
                  key={v || 'azul'}
                  type="button"
                  aria-pressed={on}
                  title={nome}
                  onClick={() => muda({ cor: v || undefined, corp: undefined })}
                  className={cn('flex min-h-[44px] items-center gap-2 rounded-full border-2 py-1 pr-3 pl-1.5 text-[13px] font-bold', on ? 'border-primary bg-primary-soft' : 'border-border bg-surface')}
                >
                  <span className="grid h-7 w-7 place-items-center rounded-full text-[14px] text-white" style={{ background: hex }}>{on ? '✓' : ''}</span>
                  {nome}
                </button>
              );
            })}
            <label className="flex min-h-[44px] items-center gap-2 rounded-full border-2 border-border bg-surface px-3 text-[13px] font-bold">
              Outra cor
              <input
                type="color"
                aria-label="Escolher outra cor de destaque"
                value={a.corp ?? '#1d5fd1'}
                onChange={(e) => muda({ corp: e.target.value, cor: undefined })}
                className="h-7 w-9 cursor-pointer rounded border border-border bg-transparent p-0"
              />
            </label>
          </div>
        </Field>
        <Field label="Tamanho do texto">
          <Opcoes
            rotulo="Tamanho do texto"
            valor={a.texto ?? ''}
            onChange={(v) => muda({ texto: v || undefined })}
            opcoes={[['pequeno', 'Pequeno'], ['', 'Normal'], ['grande', 'Grande'], ['muito', 'Muito grande'], ['enorme', 'Enorme']]}
          />
        </Field>
        <Field label="Letra">
          <Opcoes
            rotulo="Letra"
            valor={a.fonte ?? ''}
            onChange={(v) => muda({ fonte: v || undefined })}
            opcoes={[['', 'Padrão (Atkinson, fácil de ler)'], ['sistema', 'Do aparelho'], ['serifa', 'Com serifa']]}
          />
        </Field>
        <Field label="Contraste">
          <Opcoes rotulo="Contraste" valor={a.contraste ?? ''} onChange={(v) => muda({ contraste: v || undefined })} opcoes={[['', 'Normal'], ['alto', 'Alto']]} />
        </Field>
        <Field label="Animações">
          <Opcoes rotulo="Animações" valor={a.movimento ?? ''} onChange={(v) => muda({ movimento: v || undefined })} opcoes={[['', 'Normais'], ['reduzido', 'Menos animações']]} />
        </Field>
        <Field label="Fundo da página (modo claro)">
          <Opcoes
            rotulo="Fundo da página"
            valor={a.fundo ?? ''}
            onChange={(v) => muda({ fundo: v || undefined })}
            opcoes={[['', 'Creme (padrão)'], ['branco', 'Branco'], ['frio', 'Cinza-azulado'], ['verde', 'Verde claro'], ['rosado', 'Rosado']]}
          />
        </Field>
      </div>
    </Card>
  );
}
