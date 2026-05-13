import { createContext, useContext, useRef, useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const routeOrder: Record<string, number> = {
  '/dashboard':  0,
  '/inventory':  1,
  '/clearances': 2,
  '/tickets':    3,
}

type Direction = 'down' | 'up'
const NavigationContext = createContext<Direction>('down')

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const prevIndex = useRef(routeOrder[location.pathname] ?? 0)
  const [direction, setDirection] = useState<Direction>('down')

  useEffect(() => {
    const curr = routeOrder[location.pathname] ?? 0
    setDirection(curr >= prevIndex.current ? 'down' : 'up')
    prevIndex.current = curr
  }, [location.pathname])

  return <NavigationContext.Provider value={direction}>{children}</NavigationContext.Provider>
}

export const useNavDirection = () => useContext(NavigationContext)
