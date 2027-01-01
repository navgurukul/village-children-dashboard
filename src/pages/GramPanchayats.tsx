import React, { useState, useMemo, useEffect, useRef } from 'react';
import { format } from 'date-fns';
import { Button } from "@/components/ui/button";
import GramPanchayatHeader from '../components/gramPanchayats/GramPanchayatsHeader';
import GramPanchayatSearchAndActions from '../components/gramPanchayats/GramPanchayatsSearchAndActions';
import GramPanchayatFilters from '../components/gramPanchayats/GramPanchayatsFilters';
import FilterChips from '../components/FilterChips';
import GramPanchayatTable from '../components/gramPanchayats/GramPanchayatsTable';
import GramPanchayatCardList from '../components/gramPanchayats/GramPanchayatsCardList';
import { useIsMobile } from "@/hooks/use-mobile";
import { apiClient, GramPanchayat as ApiGramPanchayat } from '../lib/api';
import mixpanel from '../lib/mixpanel';
import { GRAM_PANCHAYAT_STATUS_OPTIONS } from '../lib/gramPanchayatFilters';
import { useToast } from '@/hooks/use-toast';
import { ExportJob } from '../components/NotificationCenter';
import { 
  generateExportJobKey, 
  findExistingJob, 
  createEnhancedExportJob,
  cleanupExpiredJobs,
  ExportFilters 
} from '../utils/exportDeduplication';

interface GramPanchayatDisplayData {
  id: string;
  name: string;
  district: string;
  block?: string; // Single block property
  blocks?: string[]; // Array of blocks for backward compatibility
  totalChildren: number;
  enrolled: number;
  dropout: number;
  neverEnrolled: number;
  totalParas?: number;
  assignedBalMitra?: string; // Added assignedBalMitra field
  createdAt: string; 
}

interface GramPanchayatsProps {
  onAddGramPanchayat: () => void;
  onBulkUpload: () => void;
  onGramPanchayatClick: (gramPanchayatData: any) => void;
  onEditGramPanchayat: (gramPanchayat: any) => void;
  onDeleteGramPanchayat: (gramPanchayatId: string) => void;
  onAddExportJob?: (job: ExportJob) => void;
  onUpdateExportJob?: (jobId: string, updates: Partial<ExportJob>) => void;
}

const GramPanchayats = ({ 
  onAddGramPanchayat, 
  onBulkUpload, 
  onGramPanchayatClick, 
  onEditGramPanchayat, 
  onDeleteGramPanchayat,
  onAddExportJob,
  onUpdateExportJob 
}: GramPanchayatsProps) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [blockFilter, setBlockFilter] = useState('all');
  const [panchayatFilter, setPanchayatFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [panchayatsByBlock, setPanchayatsByBlock] = useState<Record<string, string[]>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [gramPanchayatsList, setGramPanchayatsList] = useState<ApiGramPanchayat[]>([]);
  const [availableBlocks, setAvailableBlocks] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  // Ignore list responses from older filter selections that arrive late
  const listRequestId = useRef(0);
  const itemsPerPage = 20;
  const isMobile = useIsMobile();
  const { toast } = useToast();

  // Initialize cleanup on component mount
  useEffect(() => {
    cleanupExpiredJobs();
  }, []);

  // Fetch blocks data from API
  const fetchBlocksData = async () => {
    try {
      const response = await apiClient.getDistrictGramPanchayats();

      if (response.success && response.data) {
        // Check if the response is an array
        if (Array.isArray(response.data)) {
          // Extract block names from the array of objects
          const blocks: string[] = response.data.map(item => item.block);
          setAvailableBlocks(blocks);
        } 
        // Handle the other response formats as before
        else if (response.data.blocks && response.data.blocks.length > 0) {
          setAvailableBlocks(response.data.blocks);
        } else if (response.data.blockGramPanchayats) {
          const blocks: string[] = response.data.blockGramPanchayats.map(item => item.block);
          setAvailableBlocks(blocks);
        } else {
          setAvailableBlocks([]);
        }
      } else {
        setAvailableBlocks([]);
      }
    } catch (error) {
      // On error, fallback to extracting blocks from already-loaded gram panchayat data
      const blocks = new Set<string>();
      gramPanchayatsList.forEach(gp => {
        if (gp.blocks && gp.blocks.length > 0) {
          gp.blocks.forEach(block => blocks.add(block));
        }
      });
      setAvailableBlocks(Array.from(blocks));
    }
  };

  // Panchayat names per block, for the Panchayat filter
  const fetchPanchayatOptions = async () => {
    try {
      const response = await apiClient.getBlocksGramPanchayats();
      if (response.success && Array.isArray(response.data)) {
        const map: Record<string, string[]> = {};
        response.data.forEach(item => {
          map[item.block] = item.gramPanchayats || [];
        });
        setPanchayatsByBlock(map);
      }
    } catch (error) {
      console.error('Error fetching panchayat options:', error);
    }
  };

  // Panchayats for the chosen block, or every panchayat when no block is chosen
  const panchayatOptions = useMemo(() => {
    const names: string[] = blockFilter !== 'all'
      ? (panchayatsByBlock[blockFilter] || [])
      : Object.keys(panchayatsByBlock).reduce<string[]>((all, block) => all.concat(panchayatsByBlock[block] || []), []);
    return Array.from(new Set<string>(names)).sort((a, b) => a.localeCompare(b));
  }, [panchayatsByBlock, blockFilter]);

  // Load gram panchayats from API
  const loadGramPanchayats = async () => {
    const requestId = ++listRequestId.current;
    try {
      setLoading(true);

      const response = await apiClient.getGramPanchayats({
        page: currentPage,
        limit: itemsPerPage,
        block: blockFilter !== 'all' ? blockFilter : undefined,
        gramPanchayat: panchayatFilter !== 'all' ? panchayatFilter : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        search: debouncedSearchTerm || undefined
      });
      if (requestId !== listRequestId.current) return;
      
      if (response.success) {
        setGramPanchayatsList(response.data.items);
        setTotalCount(response.data.pagination.totalCount);
      } else {
        toast({
          title: "Error",
          description: "Failed to load gram panchayats",
          variant: "destructive",
        });
      }
    } catch (error) {
      if (requestId !== listRequestId.current) return;
      toast({
        title: "Error",
        description: "Failed to load gram panchayats",
        variant: "destructive",
      });
    } finally {
      if (requestId === listRequestId.current) {
        setLoading(false);
      }
    }
  };

  // Load blocks data on mount
  useEffect(() => {
    fetchBlocksData();
    fetchPanchayatOptions();
  }, []);

  // Load gram panchayats from API
  useEffect(() => {
    loadGramPanchayats();
  }, [currentPage, blockFilter, panchayatFilter, statusFilter, debouncedSearchTerm]);

  // Debounce search term
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 500); // 500ms delay

    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Reset to first page when search changes
  useEffect(() => {
    if (debouncedSearchTerm) {
      setCurrentPage(1);
    }
  }, [debouncedSearchTerm]);

  // Convert API gram panchayats to display format
  const gramPanchayatDisplayData: GramPanchayatDisplayData[] = useMemo(() => {
    if (!gramPanchayatsList || !Array.isArray(gramPanchayatsList)) {
      return [];
    }
    
    return gramPanchayatsList.map(gp => {
      return {
        id: gp.id,
        name: gp.name,
        district: gp.district,
        block: gp.block || (gp.blocks && gp.blocks.length > 0 ? gp.blocks[0] : ''), // Use single block property if available
        blocks: gp.blocks,
        totalChildren: gp.totalChildren || 0,
        enrolled: gp.enrolledChildren || 0,
        dropout: gp.dropoutChildren || 0,
        neverEnrolled: gp.neverEnrolledChildren || 0,
        totalParas: gp.totalParas || 0,
        assignedBalMitra: gp.assignedBalMitra || '',
        createdAt: gp.createdAt // Map createdAt field
      };
    });
  }, [gramPanchayatsList]);

  // Use data directly from API response since filtering is done server-side
  const filteredData = useMemo(() => {
    return gramPanchayatDisplayData;
  }, [gramPanchayatDisplayData]);

  const totalPages = Math.ceil(totalCount / itemsPerPage);

  const handleBlockFilterChange = (value: string) => {
    setBlockFilter(value);
    setPanchayatFilter('all'); // The panchayat list depends on the block
    setCurrentPage(1);
  };

  const handlePanchayatFilterChange = (value: string) => {
    setPanchayatFilter(value);
    setCurrentPage(1);
  };

  const handleStatusFilterChange = (value: string) => {
    setStatusFilter(value);
    setCurrentPage(1);
  };

  const handleFilterChange = (filterId: string, value: string) => {
    if (filterId === 'block') {
      handleBlockFilterChange(value);
    } else if (filterId === 'gramPanchayat') {
      handlePanchayatFilterChange(value);
    } else if (filterId === 'status') {
      handleStatusFilterChange(value);
    }
  };

  const handleDeleteGramPanchayat = async (gramPanchayatId: string) => {
    const gramPanchayat = gramPanchayatsList.find(gp => gp.id === gramPanchayatId);

    toast({
      title: "Deleting...",
      description: "Please wait while we delete the Gram Panchayat",
    });

    try {
      const response = await apiClient.deletePara(gramPanchayatId); // Still using the same delete endpoint
      if (response.success) {
        toast({
          title: "Success",
          description: "Gram Panchayat deleted successfully",
        });
        await loadGramPanchayats(); // Reload the data
      }
    } catch (error) {
      console.error('Error deleting gram panchayat:', error);
      toast({
        title: "Error",
        description: "Failed to delete gram panchayat",
        variant: "destructive",
      });
    }
  };

  const filterOptions = useMemo(() => {
    return [
      {
        id: 'block',
        label: 'Block',
        value: blockFilter,
        options: [
          { label: 'All Blocks', value: 'all' },
          ...(availableBlocks || []).map(block => ({ label: block, value: block }))
        ]
      },
      {
        id: 'gramPanchayat',
        label: 'Panchayat',
        value: panchayatFilter,
        options: [
          { label: 'All Panchayats', value: 'all' },
          ...panchayatOptions.map(name => ({ label: name, value: name }))
        ]
      },
      {
        id: 'status',
        label: 'Status',
        value: statusFilter,
        options: GRAM_PANCHAYAT_STATUS_OPTIONS
      }
    ];
  }, [availableBlocks, blockFilter, panchayatOptions, panchayatFilter, statusFilter]);

  // CSV helpers
  const csvEscape = (v: any) => {
    if (v === null || v === undefined) return '""';
    const s = String(v);
    return `"${s.replace(/"/g, '""')}"`;
  };

  const exportGramPanchayatsCSV = (rows: GramPanchayatDisplayData[], filename = 'gram_panchayats.csv') => {
    const headers = [
      'ID',
      'Gram Panchayat Name',
      'District',
      'Block',
      'Total Children',
      'Enrolled Children',
      'Dropout Children',
      'Never Enrolled Children',
      'Assigned Bal Mitra',
      'Created At'
    ];

    const csv = [
      headers.join(','),
      ...rows.map(r =>
        [
          csvEscape(r.id),
          csvEscape(r.name),
          csvEscape(r.district),
          csvEscape(r.block || ''),
          csvEscape(r.totalChildren ?? 0),
          csvEscape(r.enrolled ?? 0),
          csvEscape(r.dropout ?? 0),
          csvEscape(r.neverEnrolled ?? 0),
          csvEscape(r.assignedBalMitra || r.name || 'Not Assigned'),
          csvEscape(new Date(r.createdAt).toLocaleDateString())
        ].join(',')
      )
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Unified export handler passed to child component
  // The all-data export only sends Block and search, so its de-duplication key uses just those
  const getCurrentFilters = (): ExportFilters => ({
    blockFilter,
    searchTerm: debouncedSearchTerm
  });

  const handleExportCSV = async (type: 'current' | 'all') => {
    const userId = localStorage.getItem('user_id') || 'unknown';
    const userName = localStorage.getItem('user_name') || 'unknown';
    const userEmail = localStorage.getItem('user_email') || 'unknown';
    const userRole = localStorage.getItem('user_role') || 'unknown';

    if (type === 'current') {
      // frontend CSV export (current page)
      const fileName = `gram_panchayats_${format(new Date(), 'yyyy-MM-dd')}.csv`;
      exportGramPanchayatsCSV(filteredData, fileName);
      toast({ title: 'Success', description: 'Gram Panchayat records exported successfully.' });

      // Mixpanel tracking for current page export
      mixpanel.track('Export CSV', {
        user_id: userId,
        user_name: userName,
        user_email: userEmail,
        user_role: userRole,
        export_type: 'current_page',
        export_page: 'Gram Panchayats',
        filters_applied: {
          block: blockFilter,
          gramPanchayat: panchayatFilter,
          status: statusFilter,
          search: debouncedSearchTerm
        }
      });
      return;
    }

    // backend export for ALL data with deduplication
    const currentFilters = getCurrentFilters();
    const jobKey = generateExportJobKey('gram-panchayat-export', 'all', currentFilters);
    const existingJob = findExistingJob(jobKey);

    // Check for existing job
    if (existingJob) {
      if (existingJob.status === 'completed' && existingJob.downloadUrl) {
        // Download existing file
        window.open(existingJob.downloadUrl, '_blank');
        toast({ title: 'Downloaded', description: 'Using previously generated export file.' });
        return;
      } else if (existingJob.status === 'processing' || existingJob.status === 'pending') {
        // Job already in progress
        toast({ title: 'Export in Progress', description: 'A similar export is already being processed. Check notifications for updates.' });
        return;
      }
    }

    toast({ title: 'Exporting', description: 'Preparing full export. This may take a while.' });
    try {
      // Build query parameters from filters 
      const params = new URLSearchParams();
      if (blockFilter !== 'all') params.append('block', blockFilter);
      if (debouncedSearchTerm) params.append('search', debouncedSearchTerm);

      const queryString = params.toString();
      const endpoint = `/export/gramPanchayat${queryString ? `?${queryString}` : ''}`;
      
      const response = await apiClient.get(endpoint);

      if (response.success && response.data && typeof response.data === 'object' && 'jobId' in response.data) {
        const jobId = (response.data as any).jobId;

        // Create enhanced job with deduplication data
        const baseJob: ExportJob = {
          id: jobId,
          status: 'processing',
          createdAt: new Date(),
          title: 'Gram Panchayat CSV Export - All Data',
          fileName: `gram_panchayats_all_${format(new Date(), 'yyyy-MM-dd')}.csv`,
          type: 'gram-panchayat-export'
        };

        const enhancedJob = createEnhancedExportJob(baseJob, jobKey, 'all', currentFilters);

        if (onAddExportJob) {
          onAddExportJob(enhancedJob);
        }

        // Mixpanel tracking for full export
        mixpanel.track('Export CSV', {
          user_id: userId,
          user_name: userName,
          user_email: userEmail,
          user_role: userRole,
          export_type: 'all',
          export_page: 'Gram Panchayats',
          job_id: jobId,
          filters_applied: {
            block: blockFilter,
            search: debouncedSearchTerm
          }
        });

        toast({ title: 'Export Started', description: 'Your export is being processed. Check notifications for updates.' });
      } else {
        throw new Error('Failed to start export');
      }
    } catch (error) {
      console.error('Export error:', error);
      toast({ 
        title: 'Export failed', 
        description: 'Failed to start export. Please try again.',
        variant: 'destructive' 
      });
    }
  };

  return (
    <div className="p-6 bg-background min-h-screen">
      <div className="max-w-7xl mx-auto space-y-6">
        {!isMobile && <GramPanchayatHeader />}
        
        {isMobile ? (
          <div className="space-y-4">
            <h1 className="text-3xl font-bold text-foreground">Gram Panchayats</h1>
            
            {/* Search Bar - Full Width */}
            <GramPanchayatSearchAndActions
               searchTerm={searchTerm}
               onSearchChange={setSearchTerm}
               onAddGramPanchayat={onAddGramPanchayat}
               onBulkUpload={onBulkUpload}
               onExportCSV={handleExportCSV}
               currentPageCount={filteredData.length}
               totalCount={totalCount}
               isMobile={true}
               currentFilters={getCurrentFilters()}
             />

            {/* Filter Chips */}
            <FilterChips
               filters={filterOptions}
               onFilterChange={handleFilterChange}
             />

            <div className="text-muted-foreground text-xs">
              Showing {filteredData.length} of {totalCount} gram panchayats
            </div>

            {/* Gram Panchayats Card List (mobile) */}
            <GramPanchayatCardList
              gramPanchayats={filteredData as any}
              onGramPanchayatClick={(gpId) => {
                const gramPanchayat = gramPanchayatsList.find(gp => gp.id === gpId);
                if (gramPanchayat) onGramPanchayatClick(gramPanchayat);
              }}
              onEditGramPanchayat={(gpId) => {
                const gramPanchayat = gramPanchayatsList.find(gp => gp.id === gpId);
                if (gramPanchayat) onEditGramPanchayat(gramPanchayat);
              }}
              onDeleteGramPanchayat={handleDeleteGramPanchayat}
            />
          </div>
        ) : (
          <>
            <GramPanchayatSearchAndActions
               searchTerm={searchTerm}
               onSearchChange={setSearchTerm}
               onAddGramPanchayat={onAddGramPanchayat}
               onBulkUpload={onBulkUpload}
               onExportCSV={handleExportCSV}
               currentPageCount={filteredData.length}
               totalCount={totalCount}
               currentFilters={getCurrentFilters()}
             />

            <GramPanchayatFilters
               blockFilter={blockFilter}
               blocks={availableBlocks}
               onBlockFilterChange={handleBlockFilterChange}
               panchayatFilter={panchayatFilter}
               panchayats={panchayatOptions}
               onPanchayatFilterChange={handlePanchayatFilterChange}
               statusFilter={statusFilter}
               onStatusFilterChange={handleStatusFilterChange}
             />

            <div className="text-muted-foreground text-xs">
              Showing {filteredData.length} of {totalCount} gram panchayats
            </div>

            <GramPanchayatTable
              gramPanchayats={filteredData as any}
              onGramPanchayatClick={(gpId) => {
                const gramPanchayat = gramPanchayatsList.find(gp => gp.id === gpId);
                if (gramPanchayat) onGramPanchayatClick(gramPanchayat);
              }}
              onEditGramPanchayat={(gpId) => {
                const gramPanchayat = gramPanchayatsList.find(gp => gp.id === gpId);
                if (gramPanchayat) onEditGramPanchayat(gramPanchayat);
              }}
              onDeleteGramPanchayat={handleDeleteGramPanchayat}
            />
          </>
        )}

        {totalPages > 1 && (
          <div className="flex justify-center items-center gap-2">
            <Button 
              onClick={() => setCurrentPage(Math.max(currentPage - 1, 1))}
              disabled={currentPage === 1 || loading}
              variant="outline"
            >
              Previous
            </Button>
            <span className="text-muted-foreground text-xs">
              Page {currentPage} of {totalPages}
            </span>
            <Button 
              onClick={() => setCurrentPage(Math.min(currentPage + 1, totalPages))}
              disabled={currentPage === totalPages || loading}
              variant="outline"
            >
              Next
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

export default GramPanchayats;