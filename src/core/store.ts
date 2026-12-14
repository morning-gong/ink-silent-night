import { useRef, useSyncExternalStore } from 'react'
import { INITIAL_HIGH_FREQ, INITIAL_UI, type HighFreqState, type UiState } from './types'

export interface ExternalStore<T> {
  getSnapshot: () => T
  subscribe: (listener: () => void) => () => void
  setState: (next: T) => void
  patch: (partial: Partial<T>) => void
  reset: () => void
}

export function createStore<T extends object>(initialState: T): ExternalStore<T> {
  let state: T = { ...initialState }
  const listeners = new Set<() => void>()

  const notify = () => {
    for (const listener of listeners) listener()
  }

  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setState: (next) => {
      if (Object.is(state, next)) return
      state = next
      notify()
    },
    patch: (partial) => {
      let changed = false
      const keys = Object.keys(partial) as Array<keyof T>
      for (const key of keys) {
        if (!Object.is(state[key], partial[key])) {
          changed = true
          break
        }
      }
      if (!changed) return
      state = { ...state, ...partial }
      notify()
    },
    reset: () => {
      state = { ...initialState }
      notify()
    },
  }
}

/** 高频状态（每帧更新 morph / holdProgress / fps，仅局部分支订阅） */
export const highFreqStore = createStore<HighFreqState>(INITIAL_HIGH_FREQ)

/** 低频 UI 状态（仅在交互、主题切换、降临历更新时刷新） */
export const uiStore = createStore<UiState>(INITIAL_UI)

function useStoreSelector<T, R>(store: ExternalStore<T>, selector: (state: T) => R): R {
  const lastStateRef = useRef<T | null>(null)
  const lastSliceRef = useRef<R | undefined>(undefined)

  return useSyncExternalStore(store.subscribe, () => {
    const current = store.getSnapshot()
    if (lastStateRef.current !== null && Object.is(lastStateRef.current, current)) {
      return lastSliceRef.current as R
    }
    const nextSlice = selector(current)
    if (lastStateRef.current !== null && Object.is(lastSliceRef.current, nextSlice)) {
      lastStateRef.current = current
      return lastSliceRef.current as R
    }
    lastStateRef.current = current
    lastSliceRef.current = nextSlice
    return nextSlice
  })
}

export function useHighFreqState(): HighFreqState {
  return useSyncExternalStore(highFreqStore.subscribe, highFreqStore.getSnapshot)
}

export function useHighFreqSelector<R>(selector: (state: HighFreqState) => R): R {
  return useStoreSelector(highFreqStore, selector)
}

export function useUiState(): UiState {
  return useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
}

export function useUiSelector<R>(selector: (state: UiState) => R): R {
  return useStoreSelector(uiStore, selector)
}
