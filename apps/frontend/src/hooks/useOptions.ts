import { useEffect, useEffectEvent, useState } from 'react'

/**
 * Carrega as opções de um select uma única vez. Retorna null durante a carga ou quando o usuário não pode
 * lê-las (ex.: 403), assim o filtro apenas fica oculto em vez de quebrar o relatório.
 */
export function useOptions<T>(load: () => Promise<T[]>): T[] | null {
  const [options, setOptions] = useState<T[] | null>(null)
  const runLoad = useEffectEvent(load)

  useEffect(() => {
    let active = true
    runLoad().then((data) => { if (active) setOptions(data) }).catch(() => { if (active) setOptions(null) })
    return () => { active = false }
  }, [])

  return options
}
