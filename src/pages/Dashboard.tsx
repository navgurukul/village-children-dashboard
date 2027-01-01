import React, { useState, useEffect, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FileText } from 'lucide-react';
import { useToast } from "@/hooks/use-toast";
import KPICards from '../components/dashboard/KPICards';
import FilterChips from '../components/FilterChips';
import SurveyAnalyticsFilters from '../components/survey-analytics/SurveyAnalyticsFilters';
import SurveyAnalyticsDisplay from '../components/survey-analytics/SurveyAnalyticsDisplay';
import { useIsMobile } from "@/hooks/use-mobile";
import { apiClient, DashboardSummary } from '../lib/api';
import { Survey } from '@/types/survey';
import mixpanel from '../lib/mixpanel';
import { format } from 'date-fns';
import { AGE_GROUPS } from '../lib/ageGroups';

// Format a picked date as YYYY-MM-DD in local time. toISOString() converts to UTC,
// which in India (UTC+5:30) gives the day before the one picked.
const toApiDate = (date: Date) => format(date, 'yyyy-MM-dd');

const Dashboard = () => {
  const [analyticsFilters, setAnalyticsFilters] = useState({
    dateRange: { from: undefined as Date | undefined, to: undefined as Date | undefined },
    block: 'all',
    gramPanchayat: 'all',
    ageGroup: 'all'
  });

  const [trendsDateRange, setTrendsDateRange] = useState('6months');
  const [dashboardData, setDashboardData] = useState<DashboardSummary | null>(null);
  const [blocksData, setBlocksData] = useState<any[]>([]);
  const [initialLoad, setInitialLoad] = useState(true); // NEW
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState(false);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [surveyData, setSurveyData] = useState<Survey | null>(null);
  const [overviewData, setOverviewData] = useState<any | null>(null);
  const isMobile = useIsMobile();
  const { toast } = useToast();
  // Ignore responses from older filter selections that arrive late
  const summaryRequestId = useRef(0);
  const overviewRequestId = useRef(0);

  const fetchBlocksData = async () => {
    try {
      const response = await apiClient.getBlocksGramPanchayats();
      if (response.success) {
        // Transform the data to match the expected format
        const transformedData = response.data.map(block => ({
          block: block.block,
          gramPanchayat: (block as any).gramPanchayats?.map((name: string) => ({ name, isAssigned: false })) || []
        }));
        setBlocksData(transformedData);
      }
    } catch (error) {
      console.error('Error fetching blocks data:', error);
    }
  };

  const fetchSurveyQuestions = async () => {
    try {
      const response = await apiClient.getSurveyQuestions();
      if (response.success) {
        setSurveyData(response.data);
      } else {
        toast({
          title: "Error",
          description: "Failed to fetch survey questions",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Error fetching survey questions:', error);
      toast({
        title: "Error",
        description: "Failed to fetch survey questions",
        variant: "destructive",
      });
    }
  };

  // One set of params for both the summary cards and the charts, so they always match
  const buildFilterParams = () => {
    const params: any = {
      block: analyticsFilters.block !== 'all' ? analyticsFilters.block : undefined,
      gramPanchayat: analyticsFilters.gramPanchayat !== 'all' ? analyticsFilters.gramPanchayat : undefined,
    };

    if (analyticsFilters.dateRange.from) {
      params.startDate = toApiDate(analyticsFilters.dateRange.from);
    }

    if (analyticsFilters.dateRange.to) {
      params.endDate = toApiDate(analyticsFilters.dateRange.to);
    }

    const ageGroup = AGE_GROUPS[analyticsFilters.ageGroup];
    if (ageGroup && analyticsFilters.ageGroup !== 'all') {
      params.ageFrom = ageGroup.ageFrom;
      params.ageTo = ageGroup.ageTo;
    }

    return params;
  };

  const fetchDashboardOverview = async () => {
    const requestId = ++overviewRequestId.current;
    setLoadingOverview(true);
    try {
      const response = await apiClient.getDashboardOverview(buildFilterParams());
      if (requestId !== overviewRequestId.current) return;

      if (response.success) {
        setOverviewData(response.data);
      } else {
        toast({
          title: "Error",
          description: "Failed to fetch dashboard overview",
          variant: "destructive",
        });
      }
    } catch (error) {
      if (requestId !== overviewRequestId.current) return;
      console.error('Error fetching dashboard overview:', error);
      toast({
        title: "Error",
        description: "Failed to fetch dashboard overview",
        variant: "destructive",
      });
    } finally {
      if (requestId === overviewRequestId.current) {
        setLoadingOverview(false);
      }
    }
  };

  const fetchDashboardData = async (isInitial = false) => {
    // Summary cards follow the same filters as the charts
    const requestId = ++summaryRequestId.current;
    try {
      setLoadingSummary(true);

      const response = await apiClient.getDashboardSummary(buildFilterParams());
      if (requestId !== summaryRequestId.current) return;

      if (response.success) {
        setDashboardData(response.data);
        setSummaryError(false);
      } else {
        // Don't keep showing counts from the previous filters as if they were current
        setSummaryError(true);
        toast({
          title: "Error",
          description: "Failed to fetch dashboard data",
          variant: "destructive",
        });
      }
    } catch (error) {
      if (requestId !== summaryRequestId.current) return;
      console.error('Error fetching dashboard data:', error);
      setSummaryError(true);
      toast({
        title: "Error",
        description: "Failed to fetch dashboard data",
        variant: "destructive",
      });
    } finally {
      if (requestId === summaryRequestId.current) {
        setLoadingSummary(false);
      }
    }
  };

  useEffect(() => {
    fetchBlocksData();
  }, []);

  useEffect(() => {
    fetchSurveyQuestions();
  }, []);

  // Reload the summary cards and the charts together whenever a filter changes
  // (this also runs on first load)
  useEffect(() => {
    fetchDashboardData();
    fetchDashboardOverview();
    // eslint-disable-next-line
  }, [analyticsFilters]);

  // Initial load effect
  useEffect(() => {
    setInitialLoad(false);
    
    // Track page view when component mounts with enhanced user information
    mixpanel.track('Page View', {
      page_name: 'Dashboard Page View',
      user_id: localStorage.getItem('user_id') || 'unknown',
      user_name: localStorage.getItem('user_name') || 'unknown',
      user_role: localStorage.getItem('user_role') || 'unknown',
      view_time: new Date().toISOString()
    });
    // eslint-disable-next-line
  }, []);

  // Keep initialLoad true until both initial requests complete (so skeletons only during initial dashboard load)
  useEffect(() => {
    if (!loadingSummary && !loadingOverview) {
      setInitialLoad(false);
    }
  }, [loadingSummary, loadingOverview]);

  const handleFilterChange = (filterId: string, value: string) => {
    setAnalyticsFilters(prev => {
      const newFilters = { ...prev, [filterId]: value };
      
      // Reset dependent filters when parent changes
      if (filterId === 'block') {
        newFilters.gramPanchayat = 'all';
      }
      
      // Track filter change with Mixpanel
      mixpanel.track('Page View', {
        page_name: 'Dashboard Filter Change',
        user_id: localStorage.getItem('user_id') || 'unknown',
        user_name: localStorage.getItem('user_name') || 'unknown',
        user_role: localStorage.getItem('user_role') || 'unknown',
        filter_changed: filterId,
        current_filters: {
          block: filterId === 'block' ? value : prev.block,
          gramPanchayat: filterId === 'gramPanchayat' ? value : 
                        (filterId === 'block' ? 'all' : prev.gramPanchayat),
          ageGroup: filterId === 'ageGroup' ? value : prev.ageGroup,
          dateRange: prev.dateRange
        },
        view_time: new Date().toISOString()
      });
      
      return newFilters;
    });
  };

  // Wrapper for setAnalyticsFilters to track all filter changes
  const handleAnalyticsFiltersChange = (newFilters: any) => {
    // Track filter changes with Mixpanel
    const changedFilters = Object.keys(newFilters).filter(key => {
      if (key === 'dateRange') {
        return JSON.stringify(analyticsFilters.dateRange) !== JSON.stringify(newFilters.dateRange);
      }
      return analyticsFilters[key] !== newFilters[key];
    });

    if (changedFilters.length > 0) {
      mixpanel.track('Page View', {
        page_name: 'Dashboard Filter Change',
        user_id: localStorage.getItem('user_id') || 'unknown',
        user_name: localStorage.getItem('user_name') || 'unknown',
        user_role: localStorage.getItem('user_role') || 'unknown',
        filter_changed: changedFilters.join(','),
        current_filters: {
          block: newFilters.block,
          gramPanchayat: newFilters.gramPanchayat,
          ageGroup: newFilters.ageGroup,
          dateRange: newFilters.dateRange
        },
        view_time: new Date().toISOString()
      });
    }

    // Update filters state
    setAnalyticsFilters(newFilters);
  };
  
  // Process and use analytics data directly from overview API
  const totalSurveys = overviewData?.summary?.totalSurveys || 0;
  
  // Process sections data into a format compatible with our components
  const analyticsData = React.useMemo(() => {
    if (!overviewData || !overviewData.sections) return null;
    
    // Convert the sections/questions structure into a flat map of questionId -> analytics
    const processedData: Record<string, any> = {};
    
    overviewData.sections.forEach(section => {
      section.questions.forEach(question => {
        // Important: match the key in the analytics object to the id in the question object
        const questionKey = question.questionId;

        // Map the API's questionId (q1_1) to the expected id format in our survey data
        processedData[questionKey] = {
          totalResponses: question.totalResponses,
          responseRate: question.responseRate,
          chartType: question.chartType,
          // If the question has options (multiple choice, single choice)
          data: question.options 
            ? question.options.map((option: any) => ({
                label: option.label,
                count: option.count,
                percentage: option.percentage
              }))
            // If the question has summary data (written, etc.)
            : (question.data ? [question.data] : [])
        };
      });
    });
    
    return processedData;
  }, [overviewData]);

  const gramPanchayats = React.useMemo(() => {
    if (analyticsFilters.block === 'all') return [];
    const blockObj = blocksData.find(b => b.block === analyticsFilters.block);
    return blockObj ? blockObj.gramPanchayat.map((gp: any) => gp.name) : [];
  }, [blocksData, analyticsFilters.block]);

  const filterOptions = [
    {
      id: 'block',
      label: 'Block',
      value: analyticsFilters.block,
      options: [
        { label: 'All Blocks', value: 'all' },
        ...blocksData.map(block => ({ label: block.block, value: block.block }))
      ]
    },
    {
      id: 'gramPanchayat',
      label: 'Gram Panchayat',
      value: analyticsFilters.gramPanchayat,
      options: [
        { label: 'All Gram Panchayats', value: 'all' },
        ...gramPanchayats.map(gp => ({ label: gp, value: gp }))
      ]
    },
    {
      id: 'ageGroup',
      label: 'Age Group',
      value: analyticsFilters.ageGroup,
      options: Object.entries(AGE_GROUPS).map(([value, group]) => ({ label: group.label, value }))
    }
  ];

  // Prepare KPI data
  const kpiData = dashboardData ? {
    totalChildren: dashboardData.totalChildren,
    enrolled: dashboardData.enrolled,
    dropout: dashboardData.dropout,
    neverEnrolled: dashboardData.neverEnrolled
  } : {
    totalChildren: 0,
    enrolled: 0,
    dropout: 0,
    neverEnrolled: 0
  };


  return (
    <div className="p-6 bg-background min-h-screen">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex justify-between items-center">
          <h1 className="text-3xl font-bold text-foreground">Survey Analytics Dashboard</h1>
        </div>
        {/* Dashboard Content for PDF Export */}
        <div className="dashboard-content space-y-6">
          {/*  KPI Cards */}
          {initialLoad && loadingSummary && !dashboardData ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded bg-muted/20 h-24 animate-pulse" />
              <div className="p-4 rounded bg-muted/20 h-24 animate-pulse" />
              <div className="p-4 rounded bg-muted/20 h-24 animate-pulse" />
              <div className="p-4 rounded bg-muted/20 h-24 animate-pulse" />
            </div>
          ) : summaryError ? (
            <Card className="bg-white shadow-sm border-border/40">
              <div className="p-6 text-sm text-muted-foreground">
                Summary counts couldn't be loaded for the current filters. Change a filter to try again.
              </div>
            </Card>
          ) : (
            <KPICards data={kpiData} />
          )}

          {/* Analytics Filters */}
          <Card className="bg-white shadow-sm border-border/40">
            <div className="p-6">
              {isMobile ? (
                <FilterChips
                  filters={filterOptions}
                  onFilterChange={handleFilterChange}
                />
              ) : (
                <SurveyAnalyticsFilters
                  filters={analyticsFilters}
                  onFiltersChange={handleAnalyticsFiltersChange}
                  blocksData={blocksData}
                />
              )}
            </div>
          </Card>

          {/* Survey Analytics */}
          {surveyData && (
            overviewData ? (
              <SurveyAnalyticsDisplay
                survey={surveyData}
                analyticsData={analyticsData}
                totalSurveys={totalSurveys}
                calculatedAt={overviewData.meta?.calculatedAt}
              />
            ) : (
              <div className="text-muted-foreground">No analytics available</div>
            )
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;