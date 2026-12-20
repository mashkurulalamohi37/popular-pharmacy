import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface ExtractedMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  confidence: number;
}

interface OCRResult {
  success: boolean;
  patientName?: string;
  doctorName?: string;
  date?: string;
  medicines: ExtractedMedicine[];
  rawText?: string;
  error?: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { imageBase64 } = await req.json();

    if (!imageBase64) {
      return new Response(
        JSON.stringify({ success: false, error: "No image provided", medicines: [] }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      console.error("LOVABLE_API_KEY not configured");
      return new Response(
        JSON.stringify({ success: false, error: "AI service not configured", medicines: [] }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("Processing prescription OCR request...");

    const systemPrompt = `You are a pharmacy prescription OCR assistant. Analyze prescription images and extract medicine information.

Extract the following information from the prescription image:
1. Patient name (if visible)
2. Doctor name (if visible)
3. Date (if visible)
4. List of medicines with:
   - Medicine name (exact name as written)
   - Dosage (e.g., "500mg", "250mg")
   - Frequency (e.g., "1-0-1" meaning morning-afternoon-night, "TDS" for three times daily, "BD" for twice daily)
   - Duration (e.g., "7 days", "2 weeks")
   - Estimated quantity needed

Return your response as a JSON object with this exact structure:
{
  "patientName": "string or null",
  "doctorName": "string or null", 
  "date": "string or null",
  "medicines": [
    {
      "name": "medicine name",
      "dosage": "dosage amount",
      "frequency": "frequency pattern",
      "duration": "duration",
      "quantity": number,
      "confidence": number between 0 and 1
    }
  ],
  "rawText": "all text visible in the image"
}

For handwritten prescriptions, do your best to interpret the text. Set confidence lower (0.5-0.7) for unclear text.
For printed/digital prescriptions, confidence should be higher (0.8-1.0).
If you cannot read something, include it with low confidence and your best guess.`;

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
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Please analyze this prescription image and extract all medicine information. Return the result as JSON only, no additional text.",
              },
              {
                type: "image_url",
                image_url: {
                  url: imageBase64.startsWith("data:") ? imageBase64 : `data:image/jpeg;base64,${imageBase64}`,
                },
              },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI Gateway error:", response.status, errorText);
      
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ success: false, error: "Rate limit exceeded. Please try again in a moment.", medicines: [] }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ success: false, error: "AI credits exhausted. Please add credits to continue.", medicines: [] }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      return new Response(
        JSON.stringify({ success: false, error: "Failed to process image", medicines: [] }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      console.error("No content in AI response");
      return new Response(
        JSON.stringify({ success: false, error: "No response from AI", medicines: [] }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("AI response received, parsing...");

    // Parse the JSON from the response
    let parsedResult: OCRResult;
    try {
      // Try to extract JSON from the response (it might be wrapped in markdown code blocks)
      const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/) || content.match(/```\s*([\s\S]*?)\s*```/);
      const jsonString = jsonMatch ? jsonMatch[1] : content;
      const parsed = JSON.parse(jsonString.trim());
      
      parsedResult = {
        success: true,
        patientName: parsed.patientName || undefined,
        doctorName: parsed.doctorName || undefined,
        date: parsed.date || undefined,
        medicines: (parsed.medicines || []).map((m: any) => ({
          name: m.name || "Unknown",
          dosage: m.dosage || "",
          frequency: m.frequency || "",
          duration: m.duration || "",
          quantity: typeof m.quantity === "number" ? m.quantity : parseInt(m.quantity) || 0,
          confidence: typeof m.confidence === "number" ? m.confidence : 0.7,
        })),
        rawText: parsed.rawText,
      };
    } catch (parseError) {
      console.error("Failed to parse AI response as JSON:", parseError);
      console.log("Raw content:", content);
      
      // Return partial success with raw text
      parsedResult = {
        success: true,
        medicines: [],
        rawText: content,
      };
    }

    console.log("OCR completed successfully, found", parsedResult.medicines.length, "medicines");

    return new Response(JSON.stringify(parsedResult), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Prescription OCR error:", error);
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error instanceof Error ? error.message : "Unknown error",
        medicines: [] 
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
