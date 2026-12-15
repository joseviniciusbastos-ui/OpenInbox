import { useEffect, useRef, useState } from 'react';
import { ANIMADAS } from '../../../shared/aparencia';
import { apagarImagemPropria, applyAparencia, guardarImagemPropria, imagemUrl, loadAparencia, saveAparencia, temImagemPropria, type SiriusAparencia } from '../../lib/sirius-aparencia';
import { applyTheme, type Theme } from '../../lib/theme';
import { cn, storageGet, storageSet } from '../../lib/utils';
import { Card, CardHeader } from '../../components/ui/misc';
import { Field } from '../../components/ui/form';
import { Button } from '../../components/ui/button';

// As mesmas escolhas da janela "Personalizar o painel" do Sirius (cor, texto, letra, contraste, animações), guardadas neste navegador.
// Quando se abre o e-mail pelo botão do painel, as escolhas do painel chegam aqui sozinhas.
const CORES: [string, string, string][] = [
  ['', 'Azul', '#1d5fd1'], ['verde', 'Verde', '#1b6b45'], ['turquesa', 'Turquesa', '#0e7c86'], ['ceu', 'Céu', '#0369a1'], ['indigo', 'Índigo', '#4338ca'],
  ['roxo', 'Roxo', '#6b46c1'], ['rosa', 'Rosa', '#be185d'], ['vinho', 'Vinho', '#9b2c4b'], ['vermelho', 'Vermelho', '#b42318'], ['laranja', 'Laranja', '#b45309'],
  ['marrom', 'Marrom', '#7c4a21'], ['oliva', 'Oliva', '#4d6b1f'], ['dourado', 'Dourado', '#8a5a00'], ['grafite', 'Grafite', '#3b4656'],
];

// Imagens de fundo prontas (arquivos em /fundos). O nome é o que a pessoa vê.
const IMAGENS: [string, string][] = [
  ['aurora', 'Aurora'], ['dunas', 'Dunas'], ['montanhas', 'Montanhas'], ['mar', 'Pôr do sol no mar'], ['floresta', 'Floresta'], ['noite-sirius', 'Noite de Sirius'],
  ['cidade', 'Cidade ao anoitecer'], ['ondas', 'Ondas'], ['geometrico', 'Geométrico'], ['papel', 'Papel pautado'], ['grafite', 'Grafite'],
];

// Estilos prontos, os mesmos do painel: um clique troca texto, animações e contraste de uma vez; cor, fundo e imagem não mudam.
const PRONTOS: { nome: string; descricao: string; valor: Partial<SiriusAparencia>; tema?: Theme }[] = [
  { nome: 'Padrão do Sirius', descricao: 'O jeito original', valor: {} },
  { nome: 'Leitura confortável', descricao: 'Texto grande e menos animações', valor: { texto: 'grande', movimento: 'reduzido' } },
  { nome: 'Trabalho compacto', descricao: 'Texto menor, mais coisa na tela', valor: { texto: 'pequeno' } },
  { nome: 'Alto contraste', descricao: 'Letra grande, contraste alto, sem animações', valor: { texto: 'grande', contraste: 'alto', movimento: 'reduzido' } },
  { nome: 'Noturno', descricao: 'Fundo escuro, o resto normal', valor: {}, tema: 'dark' },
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
  // As escolhas só valem de verdade depois de "Salvar"; até lá a tela mostra uma prévia e "Descartar" volta ao que estava salvo.
  const [salvo, setSalvo] = useState<{ a: SiriusAparencia; tema: Theme }>(() => ({ a: loadAparencia(), tema: storageGet<Theme>('oi.theme', 'system') }));
  const [a, setA] = useState<SiriusAparencia>(salvo.a);
  const [tema, setTema] = useState<Theme>(salvo.tema);
  const [aviso, setAviso] = useState('');
  const salvoRef = useRef(salvo);
  salvoRef.current = salvo;
  // Ao sair da tela sem salvar, a prévia é desfeita.
  useEffect(
    () => () => {
      applyAparencia(salvoRef.current.a);
      applyTheme(salvoRef.current.tema);
    },
    [],
  );
  const mudou = JSON.stringify(a) !== JSON.stringify(salvo.a) || tema !== salvo.tema;
  const muda = (patch: Partial<SiriusAparencia>) => {
    const novo = { ...a, ...patch };
    for (const k of Object.keys(novo) as (keyof SiriusAparencia)[]) if (!novo[k]) delete novo[k];
    setA(novo);
    setAviso('');
    applyAparencia(novo);
  };
  const salvar = () => {
    saveAparencia(a);
    storageSet('oi.theme', tema);
    setSalvo({ a, tema });
    setAviso('Aparência salva neste navegador.');
  };
  const descartar = () => {
    setA(salvo.a);
    setTema(salvo.tema);
    applyAparencia(salvo.a);
    applyTheme(salvo.tema);
    setAviso('');
  };
  const restaurarPadrao = () => {
    setA({});
    setTema('system');
    applyAparencia({});
    applyTheme('system');
    setAviso('');
  };
  const arquivo = useRef<HTMLInputElement>(null);
  const [erroImagem, setErroImagem] = useState('');
  const [propria, setPropria] = useState(() => temImagemPropria());
  const escolheArquivo = async (file: File | undefined) => {
    if (!file) return;
    setErroImagem('');
    try {
      await guardarImagemPropria(file);
      setPropria(true);
      muda({ imagem: 'propria' });
    } catch (e) {
      setErroImagem(e instanceof Error ? e.message : 'Não foi possível usar esta imagem.');
    }
  };
  const aplicaPronto = (p: (typeof PRONTOS)[number]) => {
    const novo: SiriusAparencia = { ...p.valor };
    if (a.cor) novo.cor = a.cor;
    if (a.corp) novo.corp = a.corp;
    if (a.fundo) novo.fundo = a.fundo;
    if (a.imagem) novo.imagem = a.imagem;
    if (a.animar) novo.animar = a.animar;
    setA(novo);
    setAviso('');
    applyAparencia(novo);
    mudaTema(p.tema ?? 'system');
  };
  const mudaTema = (t: Theme) => {
    setTema(t);
    setAviso('');
    applyTheme(t);
  };
  return (
    <Card>
      <CardHeader title="Aparência do Sirius" description="As mesmas escolhas da personalização do painel. Valem só neste navegador." />
      <div className="space-y-5 p-5">
        <Field label="Estilos prontos">
          <div role="group" aria-label="Estilos prontos" className="grid gap-2 sm:grid-cols-2">
            {PRONTOS.map((p) => (
              <button key={p.nome} type="button" onClick={() => aplicaPronto(p)} className="min-h-[44px] rounded-lg border-2 border-border bg-surface px-3.5 py-2 text-left hover:border-primary">
                <span className="block text-[14px] font-bold">{p.nome}</span>
                <span className="block text-[12.5px] text-muted">{p.descricao}</span>
              </button>
            ))}
          </div>
        </Field>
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
        <Field label="Imagem de fundo">
          <div role="group" aria-label="Imagem de fundo" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            <button
              type="button"
              aria-pressed={!a.imagem}
              onClick={() => muda({ imagem: undefined })}
              className={cn('grid aspect-video min-h-[44px] place-items-center rounded-lg border-2 bg-surface-2 text-[13px] font-bold', !a.imagem ? 'border-primary' : 'border-border hover:border-primary')}
            >
              Nenhuma
            </button>
            {IMAGENS.map(([id, nome]) => {
              const on = a.imagem === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  title={nome}
                  onClick={() => muda({ imagem: id })}
                  className={cn('relative aspect-video overflow-hidden rounded-lg border-2 bg-cover bg-center text-left', on ? 'border-primary ring-2 ring-primary' : 'border-border hover:border-primary')}
                  style={{ backgroundImage: `url("${imagemUrl(id)}")` }}
                >
                  <span className="absolute inset-x-0 bottom-0 bg-black/55 px-2 py-1 text-[12px] font-bold text-white">{on ? '✓ ' : ''}{nome}</span>
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={a.imagem === 'propria'}
              onClick={() => (propria ? muda({ imagem: 'propria' }) : arquivo.current?.click())}
              className={cn('relative aspect-video overflow-hidden rounded-lg border-2 bg-surface-2 bg-cover bg-center text-[13px] font-bold', a.imagem === 'propria' ? 'border-primary ring-2 ring-primary' : 'border-border hover:border-primary')}
              style={propria ? { backgroundImage: `url("${imagemUrl('propria')}")` } : undefined}
            >
              <span className={cn('absolute inset-x-0 bottom-0 px-2 py-1 text-[12px]', propria ? 'bg-black/55 text-white' : 'static grid h-full place-items-center')}>{propria ? 'Sua imagem' : '+ Usar minha imagem'}</span>
            </button>
          </div>
          <input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { void escolheArquivo(e.target.files?.[0]); e.target.value = ''; }} />
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
            <span>A imagem fica só neste navegador e não é enviada ao servidor.</span>
            <button type="button" className="font-bold text-primary-text underline" onClick={() => arquivo.current?.click()}>{propria ? 'Trocar a minha imagem' : 'Escolher do computador'}</button>
            {propria && (
              <button type="button" className="font-bold text-danger underline" onClick={() => { apagarImagemPropria(); setPropria(false); if (a.imagem === 'propria') muda({ imagem: undefined }); }}>
                Remover a minha imagem
              </button>
            )}
          </div>
          {a.imagem && ANIMADAS.has(a.imagem) && (
            <div className="mt-3">
              <Opcoes
                rotulo="Movimento da imagem"
                valor={a.animar ?? ''}
                onChange={(v) => muda({ animar: v === 'nao' ? 'nao' : undefined })}
                opcoes={[['', 'Imagem com movimento leve'], ['nao', 'Imagem parada']]}
              />
              {(a.movimento === 'reduzido') && <p className="mt-1.5 text-[12.5px] text-muted">Como "Menos animações" está ligado, a imagem fica parada de qualquer forma.</p>}
            </div>
          )}
          {erroImagem && <p role="alert" className="mt-1.5 text-[13px] font-bold text-danger">{erroImagem}</p>}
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
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2.5 rounded-b-xl border-t border-border bg-surface px-5 py-3.5">
        <Button variant="primary" size="lg" onClick={salvar} disabled={!mudou}>Salvar</Button>
        <Button variant="secondary" size="lg" onClick={descartar} disabled={!mudou}>Descartar</Button>
        <Button variant="ghost" size="lg" onClick={restaurarPadrao}>Restaurar o padrão</Button>
        <span role="status" className={cn('text-[13px] font-bold', mudou ? 'text-warning' : 'text-success')}>
          {mudou ? 'Você tem alterações que ainda não foram salvas (é só uma prévia).' : aviso}
        </span>
      </div>
    </Card>
  );
}
