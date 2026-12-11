/** Formata o horário do overlay (mesmo contrato do papel de parede). */
export function formatOverlayClock(
  options: { showSeconds?: boolean; format24h?: boolean },
  at = Date.now(),
): string {
  const showSeconds = options.showSeconds === true
  const hour12 = options.format24h === false
  return new Date(at).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: showSeconds ? '2-digit' : undefined,
    hour12,
  })
}
