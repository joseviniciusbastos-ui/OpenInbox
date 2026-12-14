import { describe, expect, it } from 'vitest';
import { conferirEscrita, temPendencia } from '../../src/shared/estilo';

const regras = (t: string) => conferirEscrita(t).map((a) => a.regra);

describe('conferência de escrita do Sirius', () => {
  it('texto limpo não tem aviso', () => {
    expect(conferirEscrita('Prezado síndico, a assembleia foi marcada para 06 de novembro de 2026. O valor é de R$ 1.500,00 (mil e quinhentos reais). Atenciosamente.')).toEqual([]);
  });

  it('dia do mês com um dígito', () => {
    expect(regras('Reunião em 6 de novembro e em 1º de março.')).toEqual(['data', 'data']);
    expect(regras('Venceu em 6/11/2026.')).toEqual(['data']);
    expect(regras('Venceu em 06/11/2026 e em 16 de novembro, também 26/11/2026.')).toEqual([]);
    expect(regras('Total em 2026/11/06 e 30 de novembro.')).toEqual([]);
  });

  it('valor em dinheiro precisa do extenso', () => {
    expect(regras('Pague R$ 150,00 até sexta.')).toEqual(['dinheiro']);
    expect(regras('Pague R$ 150,00 (cento e cinquenta reais) até sexta.')).toEqual([]);
    expect(regras('Total de R$ 12.345,67.')).toEqual(['dinheiro']);
  });

  it('prazos e quantidades por extenso', () => {
    expect(regras('Prazo de 15 dias úteis para 3 parcelas.')).toEqual(['numero', 'numero']);
    expect(regras('Prazo de quinze dias úteis.')).toEqual([]);
    expect(regras('Processo 0716287-96.2026.8.07.0007, CNPJ 12.345.678/0001-90, art. 1.336.')).toEqual([]);
  });

  it('referência entre parênteses e fórmulas de máquina', () => {
    expect(regras('Conforme decidido (ID 205409579) e (item 12 da decisão).')).toEqual(['remissao', 'remissao']);
    expect(regras('Vale ressaltar que, diante do exposto, nesse sentido, o prazo corre.')).toEqual(['formula', 'formula', 'formula']);
  });

  it('campos pendentes são o que mais pesa', () => {
    const a = conferirEscrita('Prezado {{nome}}, o acordo da unidade [PREENCHER: unidade] depende de [VERIFICAR: valor].');
    expect(a.filter((x) => x.regra === 'pendente')).toHaveLength(3);
    expect(temPendencia(a)).toBe(true);
    expect(temPendencia(conferirEscrita('Tudo certo.'))).toBe(false);
  });
});
