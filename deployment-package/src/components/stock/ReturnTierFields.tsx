import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { PurchaseReturnTier } from '@/lib/returnLineFinancials';

export function ReturnTierFields({
  disabled,
  type,
  valueStr,
  onTypeChange,
  onValueChange,
  className,
}: {
  disabled: boolean;
  type: PurchaseReturnTier;
  valueStr: string;
  onTypeChange: (t: PurchaseReturnTier) => void;
  onValueChange: (s: string) => void;
  className?: string;
}) {
  return (
    <div className={className ?? 'flex flex-col gap-1 w-[118px] shrink-0'}>
      <Select
        value={type}
        disabled={disabled}
        onValueChange={(v) => {
          const t = v as PurchaseReturnTier;
          onTypeChange(t);
          if (t === 'none') onValueChange('');
        }}
      >
        <SelectTrigger className="h-8 text-xs px-2">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">None</SelectItem>
          <SelectItem value="fixed">Fixed</SelectItem>
          <SelectItem value="percentage">%</SelectItem>
        </SelectContent>
      </Select>
      {type !== 'none' && (
        <Input
          type="number"
          min={0}
          step="0.01"
          disabled={disabled}
          className="h-7 text-xs text-right tabular-nums"
          placeholder={type === 'percentage' ? '%' : 'Amount'}
          value={valueStr}
          onChange={(e) => onValueChange(e.target.value)}
        />
      )}
    </div>
  );
}
