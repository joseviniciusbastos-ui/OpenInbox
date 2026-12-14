// Modelos de texto e conferência de escrita do Sirius E-mail, usados no compositor.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FileText, Trash2 } from 'lucide-react';
import { del, errorText, get, post } from '../../lib/api';
import { useUser } from '../../lib/session';
import { Button } from '../../components/ui/button';
import { Checkbox, Input } from '../../components/ui/form';
import { Dialog, useToast } from '../../components/ui/overlay';
import type { Aviso } from '../../../shared/estilo';

export interface Modelo {
  id: number;
  nome: string;
  assunto: string;
  html: string;
  shared: boolean;
  mine: boolean;
}

// Janela dos modelos: inserir um, guardar o texto atual como novo, excluir os próprios.
export function ModelosDialog({ open, onClose, currentHtml, currentSubject, onUse }: { open: boolean; onClose: () => void; currentHtml: string; currentSubject: string; onUse: (m: Modelo) => void }) {
  const user = useUser();
  const toast = useToast();
  const qc = useQueryClient();
  const [nome, setNome] = useState('');
  const [shared, setShared] = useState(false);
  const podeCompartilhar = user?.role === 'owner' || user?.role === 'admin';
  const { data } = useQuery({ queryKey: ['modelos'], queryFn: () => get<{ modelos: Modelo[] }>('/modelos'), enabled: open });
  const salvar = useMutation({
    mutationFn: () => post('/modelos', { name: nome, subject: currentSubject, html: currentHtml, shared }),
    onSuccess: () => {
      setNome('');
      setShared(false);
      qc.invalidateQueries({ queryKey: ['modelos'] });
      toast.success('Modelo guardado.');
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const excluir = useMutation({
    mutationFn: (id: number) => del(`/modelos/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['modelos'] }),
    onError: (e) => toast.error(errorText(e)),
  });
  const lista = data?.modelos ?? [];
  const vazio = !currentHtml.replace(/<[^>]*>/g, '').trim();
  return (
    <Dialog open={open} onClose={onClose} title="Modelos de texto" description="Respostas prontas. Os do escritório aparecem para todos." size="md" footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className="space-y-4">
        <ul className="max-h-64 space-y-1 overflow-y-auto">
          {lista.length === 0 && <li className="text-[13px] text-faint">Nenhum modelo ainda.</li>}
          {lista.map((m) => (
            <li key={m.id} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px]">
              <FileText className="h-3.5 w-3.5 shrink-0 text-faint" />
              <button type="button" className="min-w-0 flex-1 truncate text-left hover:text-primary-text" onClick={() => { onUse(m); onClose(); }}>
                {m.nome}
                {m.shared && <span className="ml-2 text-xs text-faint">do escritório</span>}
              </button>
              {(m.mine || podeCompartilhar) && (
                <button type="button" aria-label={`Excluir o modelo ${m.nome}`} className="grid h-6 w-6 place-items-center rounded text-faint hover:bg-surface-2 hover:text-danger" onClick={() => window.confirm(`Excluir o modelo "${m.nome}"?`) && excluir.mutate(m.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="space-y-2 border-t border-border pt-3">
          <div className="text-[13px] font-medium">Guardar o texto atual como modelo</div>
          <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do modelo" maxLength={80} />
          {podeCompartilhar && <Checkbox label="Modelo do escritório" hint="Todos os usuários poderão usar." checked={shared} onChange={setShared} />}
          <Button variant="primary" disabled={!nome.trim() || vazio} loading={salvar.isPending} onClick={() => salvar.mutate()}>
            Guardar modelo
          </Button>
          {vazio && <div className="text-xs text-faint">Escreva o texto na mensagem antes de guardar.</div>}
        </div>
      </div>
    </Dialog>
  );
}

// Lista de avisos de escrita, antes do envio.
export function AvisosDialog({ avisos, onClose, onSendAnyway }: { avisos: Aviso[] | null; onClose: () => void; onSendAnyway: (() => void) | null }) {
  if (!avisos) return null;
  return (
    <Dialog
      open
      onClose={onClose}
      title="Conferência de escrita"
      icon={<AlertTriangle />}
      tone="warning"
      description="Pontos que o escritório costuma corrigir antes de enviar."
      size="md"
      footer={
        <>
          <Button onClick={onClose}>Voltar e corrigir</Button>
          {onSendAnyway && (
            <Button variant="primary" onClick={onSendAnyway}>
              Enviar assim mesmo
            </Button>
          )}
        </>
      }
    >
      <ul className="max-h-72 space-y-2 overflow-y-auto text-[13px]">
        {avisos.map((a, i) => (
          <li key={i} className="rounded-lg border border-border px-3 py-2">
            <span className={a.gravidade === 'pendente' ? 'font-medium text-danger' : 'font-medium'}>{a.trecho}</span>
            <div className="text-muted">{a.mensagem}</div>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
