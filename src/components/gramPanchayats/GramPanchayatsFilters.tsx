import React from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Filter } from 'lucide-react';
import { GRAM_PANCHAYAT_STATUS_OPTIONS } from '@/lib/gramPanchayatFilters';

interface GramPanchayatFiltersProps {
  blockFilter: string;
  blocks: string[];
  onBlockFilterChange: (value: string) => void;
  panchayatFilter?: string;
  panchayats?: string[];
  onPanchayatFilterChange?: (value: string) => void;
  statusFilter?: string;
  onStatusFilterChange?: (value: string) => void;
}

const GramPanchayatFilters = ({
  blockFilter,
  blocks,
  onBlockFilterChange,
  panchayatFilter = 'all',
  panchayats = [],
  onPanchayatFilterChange,
  statusFilter = 'all',
  onStatusFilterChange
}: GramPanchayatFiltersProps) => {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex items-center gap-2">
        <Filter className="h-4 w-4" />
        <span className="font-medium">Filters</span>
      </div>
      <Select value={blockFilter} onValueChange={onBlockFilterChange}>
        <SelectTrigger className="w-[180px] bg-white">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Blocks</SelectItem>
          {blocks && blocks.map(block => (
            <SelectItem key={block} value={block}>{block}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      {onPanchayatFilterChange && (
        <Select value={panchayatFilter} onValueChange={onPanchayatFilterChange}>
          <SelectTrigger className="w-[180px] bg-white">
            <SelectValue placeholder="All Panchayats" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Panchayats</SelectItem>
            {panchayats.map(panchayat => (
              <SelectItem key={panchayat} value={panchayat}>{panchayat}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {onStatusFilterChange && (
        <Select value={statusFilter} onValueChange={onStatusFilterChange}>
          <SelectTrigger className="w-[180px] bg-white">
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            {GRAM_PANCHAYAT_STATUS_OPTIONS.map(option => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
};

export default GramPanchayatFilters;
