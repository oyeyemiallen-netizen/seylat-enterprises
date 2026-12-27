import { useEffect, useState } from 'react';
import { readCustomerLimits } from '../../services/operations';

/** The customer's own quotas (special arrangement), which replace products' normal max per order. Read again whenever `active` turns on. */
export function useCustomerLimits(customerId: string | undefined, active = true) {
  const [limits, setLimits] = useState<Map<string, number> | undefined>(undefined);
  useEffect(() => {
    if (!customerId) { setLimits(undefined); return; }
    if (!active) return;
    let live = true;
    readCustomerLimits(customerId).then(m => { if (live) setLimits(m); });
    return () => { live = false; };
  }, [customerId, active]);
  return limits;
}
