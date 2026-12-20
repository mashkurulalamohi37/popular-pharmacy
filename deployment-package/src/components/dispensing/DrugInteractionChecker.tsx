import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  AlertCircle,
  ChevronDown,
  Loader2,
  Pill,
  Activity,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

type InteractionType = "drug-drug" | "drug-allergy" | "drug-condition" | "duplicate-therapy";
type Severity = "mild" | "moderate" | "severe";
type RiskLevel = "low" | "moderate" | "high";

interface Interaction {
  type: InteractionType;
  severity: Severity;
  drugs: string[];
  description: string;
  recommendation: string;
}

interface InteractionResult {
  hasInteractions: boolean;
  overallRisk: RiskLevel;
  interactions: Interaction[];
  summary: string;
}

interface DrugInteractionCheckerProps {
  medicines: { name: string; id?: string }[];
  patientAllergies?: string[];
  patientConditions?: string[];
  onCheckComplete?: (result: InteractionResult) => void;
  compact?: boolean;
}

const severityConfig: Record<Severity, { icon: typeof AlertCircle; color: string; bg: string }> = {
  severe: { icon: AlertCircle, color: "text-destructive", bg: "bg-destructive/10 border-destructive/30" },
  moderate: { icon: AlertTriangle, color: "text-amber-600", bg: "bg-amber-500/10 border-amber-500/30" },
  mild: { icon: Activity, color: "text-blue-600", bg: "bg-blue-500/10 border-blue-500/30" },
};

const riskConfig: Record<RiskLevel, { icon: typeof ShieldCheck; color: string; text: string }> = {
  low: { icon: ShieldCheck, color: "text-emerald-600", text: "Low Risk" },
  moderate: { icon: ShieldAlert, color: "text-amber-600", text: "Moderate Risk" },
  high: { icon: ShieldAlert, color: "text-destructive", text: "High Risk" },
};

const typeLabels: Record<InteractionType, string> = {
  "drug-drug": "Drug-Drug Interaction",
  "drug-allergy": "Allergy Concern",
  "drug-condition": "Condition Contraindication",
  "duplicate-therapy": "Duplicate Therapy",
};

export function DrugInteractionChecker({
  medicines,
  patientAllergies = [],
  patientConditions = [],
  onCheckComplete,
  compact = false,
}: DrugInteractionCheckerProps) {
  const [result, setResult] = useState<InteractionResult | null>(null);
  const [expandedItems, setExpandedItems] = useState<Set<number>>(new Set());

  const checkMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("check-drug-interactions", {
        body: {
          medicines: medicines.map((m) => ({ name: m.name })),
          patientAllergies,
          patientConditions,
        },
      });

      if (error) throw error;
      if (data.error) throw new Error(data.error);
      return data as InteractionResult;
    },
    onSuccess: (data) => {
      setResult(data);
      onCheckComplete?.(data);
      if (data.hasInteractions && data.overallRisk === "high") {
        toast.warning("High-risk interactions detected! Please review carefully.");
      }
    },
    onError: () => {
      toast.info(
        "Drug interaction check is not configured for this deployment (optional cloud feature)."
      );
    },
  });

  const toggleExpanded = (index: number) => {
    const newExpanded = new Set(expandedItems);
    if (newExpanded.has(index)) {
      newExpanded.delete(index);
    } else {
      newExpanded.add(index);
    }
    setExpandedItems(newExpanded);
  };

  const handleCheck = () => {
    if (medicines.length === 0) {
      toast.error("No medicines to check");
      return;
    }
    checkMutation.mutate();
  };

  if (compact && !result) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={handleCheck}
        disabled={checkMutation.isPending || medicines.length === 0}
        className="gap-2"
      >
        {checkMutation.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <ShieldCheck className="h-4 w-4" />
        )}
        Check Interactions
      </Button>
    );
  }

  return (
    <Card className={compact ? "border-0 shadow-none" : ""}>
      <CardHeader className={compact ? "px-0 pt-0" : ""}>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Pill className="h-5 w-5" />
            Drug Interaction Checker
          </CardTitle>
          {result && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCheck}
              disabled={checkMutation.isPending}
            >
              <RefreshCw className={`h-4 w-4 ${checkMutation.isPending ? "animate-spin" : ""}`} />
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className={compact ? "px-0 pb-0" : ""}>
        {/* Medicines being checked */}
        <div className="mb-4">
          <p className="text-sm text-muted-foreground mb-2">Medicines to analyze:</p>
          <div className="flex flex-wrap gap-1.5">
            {medicines.map((med, i) => (
              <Badge key={i} variant="secondary" className="text-xs">
                {med.name}
              </Badge>
            ))}
          </div>
        </div>

        {/* Check button */}
        {!result && (
          <Button
            onClick={handleCheck}
            disabled={checkMutation.isPending || medicines.length === 0}
            className="w-full"
          >
            {checkMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Analyzing...
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4 mr-2" />
                Check for Interactions
              </>
            )}
          </Button>
        )}

        {/* Results */}
        {result && (
          <div className="space-y-4">
            {/* Overall Risk */}
            <div className={`flex items-center gap-3 p-3 rounded-lg border ${
              result.overallRisk === "high" 
                ? "bg-destructive/10 border-destructive/30" 
                : result.overallRisk === "moderate"
                ? "bg-amber-500/10 border-amber-500/30"
                : "bg-emerald-500/10 border-emerald-500/30"
            }`}>
              {(() => {
                const config = riskConfig[result.overallRisk];
                const Icon = config.icon;
                return (
                  <>
                    <Icon className={`h-6 w-6 ${config.color}`} />
                    <div>
                      <p className={`font-semibold ${config.color}`}>{config.text}</p>
                      <p className="text-sm text-muted-foreground">{result.summary}</p>
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Interactions List */}
            {result.interactions.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium">
                  {result.interactions.length} Issue{result.interactions.length !== 1 ? "s" : ""} Found
                </p>
                {result.interactions.map((interaction, index) => {
                  const config = severityConfig[interaction.severity];
                  const Icon = config.icon;
                  const isExpanded = expandedItems.has(index);

                  return (
                    <Collapsible key={index} open={isExpanded} onOpenChange={() => toggleExpanded(index)}>
                      <CollapsibleTrigger asChild>
                        <button className={`w-full p-3 rounded-lg border text-left transition-colors hover:bg-muted/50 ${config.bg}`}>
                          <div className="flex items-start gap-3">
                            <Icon className={`h-5 w-5 mt-0.5 flex-shrink-0 ${config.color}`} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <Badge variant="outline" className="text-xs capitalize">
                                  {interaction.severity}
                                </Badge>
                                <span className="text-xs text-muted-foreground">
                                  {typeLabels[interaction.type]}
                                </span>
                              </div>
                              <p className="text-sm font-medium mt-1">
                                {interaction.drugs.join(" + ")}
                              </p>
                              <p className="text-sm text-muted-foreground line-clamp-1">
                                {interaction.description}
                              </p>
                            </div>
                            <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                          </div>
                        </button>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div className="px-3 pb-3 pt-2 ml-8 space-y-2">
                          <div>
                            <p className="text-xs font-medium text-muted-foreground">Details</p>
                            <p className="text-sm">{interaction.description}</p>
                          </div>
                          <div>
                            <p className="text-xs font-medium text-muted-foreground">Recommendation</p>
                            <p className="text-sm">{interaction.recommendation}</p>
                          </div>
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  );
                })}
              </div>
            )}

            {/* No interactions */}
            {!result.hasInteractions && (
              <Alert className="bg-emerald-500/10 border-emerald-500/30">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <AlertTitle className="text-emerald-600">No Interactions Detected</AlertTitle>
                <AlertDescription>
                  The analyzed medicines appear safe to dispense together based on available data.
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
