import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { medicines, patientAllergies = [], patientConditions = [] } = await req.json();

    if (!medicines || !Array.isArray(medicines) || medicines.length < 1) {
      return new Response(
        JSON.stringify({ error: "At least one medicine is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      console.error("LOVABLE_API_KEY is not configured");
      throw new Error("AI service not configured");
    }

    const medicineList = medicines.map((m: any) => m.name || m).join(", ");
    const allergiesList = patientAllergies.length > 0 ? patientAllergies.join(", ") : "None reported";
    const conditionsList = patientConditions.length > 0 ? patientConditions.join(", ") : "None reported";

    const systemPrompt = `You are a clinical pharmacology expert AI assistant. Your role is to analyze drug combinations for potential interactions, contraindications, and safety concerns.

IMPORTANT: Always provide accurate, evidence-based information. When in doubt, recommend consulting a clinical pharmacist or physician. Your analysis should be thorough but concise.

For each potential issue found, classify severity as:
- SEVERE: Life-threatening or requires immediate intervention
- MODERATE: May require dosage adjustment or close monitoring
- MILD: Minor effects, usually manageable

Always structure your response using the provided function.`;

    const userPrompt = `Analyze the following prescription for drug interactions and safety concerns:

MEDICINES PRESCRIBED:
${medicineList}

PATIENT ALLERGIES:
${allergiesList}

PATIENT MEDICAL CONDITIONS:
${conditionsList}

Check for:
1. Drug-drug interactions between the listed medicines
2. Contraindications with patient allergies
3. Contraindications with patient medical conditions
4. Any duplicate therapy concerns
5. General safety warnings

Provide your analysis using the check_interactions function.`;

    console.log("Checking interactions for:", medicineList);

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "check_interactions",
              description: "Return drug interaction analysis results",
              parameters: {
                type: "object",
                properties: {
                  hasInteractions: {
                    type: "boolean",
                    description: "Whether any interactions or concerns were found",
                  },
                  overallRisk: {
                    type: "string",
                    enum: ["low", "moderate", "high"],
                    description: "Overall risk level of the prescription",
                  },
                  interactions: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        type: {
                          type: "string",
                          enum: ["drug-drug", "drug-allergy", "drug-condition", "duplicate-therapy"],
                        },
                        severity: {
                          type: "string",
                          enum: ["mild", "moderate", "severe"],
                        },
                        drugs: {
                          type: "array",
                          items: { type: "string" },
                          description: "Medicines involved in this interaction",
                        },
                        description: {
                          type: "string",
                          description: "Brief description of the interaction",
                        },
                        recommendation: {
                          type: "string",
                          description: "Clinical recommendation to address this interaction",
                        },
                      },
                      required: ["type", "severity", "drugs", "description", "recommendation"],
                    },
                  },
                  summary: {
                    type: "string",
                    description: "Brief overall summary of the analysis (1-2 sentences)",
                  },
                },
                required: ["hasInteractions", "overallRisk", "interactions", "summary"],
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "check_interactions" } },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI Gateway error:", response.status, errorText);
      
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI service quota exceeded. Please contact support." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      throw new Error("AI analysis failed");
    }

    const data = await response.json();
    console.log("AI response received");

    // Extract the function call result
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall || toolCall.function.name !== "check_interactions") {
      console.error("Unexpected AI response format:", JSON.stringify(data));
      throw new Error("Invalid AI response format");
    }

    const result = JSON.parse(toolCall.function.arguments);
    console.log("Interaction check complete. Risk level:", result.overallRisk);

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error in check-drug-interactions:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
