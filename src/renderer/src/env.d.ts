/// <reference types="vite/client" />

import type { NenuxApi } from '@shared/api'

declare global {
  interface Window {
    nenux: NenuxApi
  }
}

export {}
