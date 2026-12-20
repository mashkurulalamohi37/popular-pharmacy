export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      batch_transfer_items: {
        Row: {
          created_at: string | null
          destination_batch_id: string | null
          id: string
          quantity: number
          source_batch_id: string
          transfer_id: string
        }
        Insert: {
          created_at?: string | null
          destination_batch_id?: string | null
          id?: string
          quantity: number
          source_batch_id: string
          transfer_id: string
        }
        Update: {
          created_at?: string | null
          destination_batch_id?: string | null
          id?: string
          quantity?: number
          source_batch_id?: string
          transfer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_transfer_items_destination_batch_id_fkey"
            columns: ["destination_batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_transfer_items_source_batch_id_fkey"
            columns: ["source_batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "batch_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_transfers: {
        Row: {
          created_at: string | null
          created_by: string | null
          from_location_id: string
          id: string
          notes: string | null
          received_at: string | null
          received_by: string | null
          status: string | null
          to_location_id: string
          transfer_number: string | null
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          from_location_id: string
          id?: string
          notes?: string | null
          received_at?: string | null
          received_by?: string | null
          status?: string | null
          to_location_id: string
          transfer_number?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          from_location_id?: string
          id?: string
          notes?: string | null
          received_at?: string | null
          received_by?: string | null
          status?: string | null
          to_location_id?: string
          transfer_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "batch_transfers_from_location_id_fkey"
            columns: ["from_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_transfers_to_location_id_fkey"
            columns: ["to_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      batches: {
        Row: {
          batch_number: string
          trade_price: number
          created_at: string | null
          expiry_date: string
          grn_number: string | null
          id: string
          location_id: string
          medicine_id: string
          mrp: number
          quantity: number
          received_date: string | null
          supplier_id: string | null
          updated_at: string | null
        }
        Insert: {
          batch_number: string
          trade_price: number
          created_at?: string | null
          expiry_date: string
          grn_number?: string | null
          id?: string
          location_id: string
          medicine_id: string
          mrp: number
          quantity?: number
          received_date?: string | null
          supplier_id?: string | null
          updated_at?: string | null
        }
        Update: {
          batch_number?: string
          trade_price?: number
          created_at?: string | null
          expiry_date?: string
          grn_number?: string | null
          id?: string
          location_id?: string
          medicine_id?: string
          mrp?: number
          quantity?: number
          received_date?: string | null
          supplier_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "batches_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batches_medicine_id_fkey"
            columns: ["medicine_id"]
            isOneToOne: false
            referencedRelation: "medicines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batches_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      cycle_count_items: {
        Row: {
          batch_id: string
          counted_at: string | null
          counted_quantity: number | null
          created_at: string | null
          cycle_count_id: string
          id: string
          is_counted: boolean | null
          notes: string | null
          system_quantity: number
          variance: number | null
        }
        Insert: {
          batch_id: string
          counted_at?: string | null
          counted_quantity?: number | null
          created_at?: string | null
          cycle_count_id: string
          id?: string
          is_counted?: boolean | null
          notes?: string | null
          system_quantity: number
          variance?: number | null
        }
        Update: {
          batch_id?: string
          counted_at?: string | null
          counted_quantity?: number | null
          created_at?: string | null
          cycle_count_id?: string
          id?: string
          is_counted?: boolean | null
          notes?: string | null
          system_quantity?: number
          variance?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cycle_count_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cycle_count_items_cycle_count_id_fkey"
            columns: ["cycle_count_id"]
            isOneToOne: false
            referencedRelation: "cycle_counts"
            referencedColumns: ["id"]
          },
        ]
      }
      cycle_counts: {
        Row: {
          completed_at: string | null
          completed_by: string | null
          count_number: string
          created_at: string | null
          created_by: string | null
          id: string
          location_id: string
          notes: string | null
          status: string
        }
        Insert: {
          completed_at?: string | null
          completed_by?: string | null
          count_number: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          location_id: string
          notes?: string | null
          status?: string
        }
        Update: {
          completed_at?: string | null
          completed_by?: string | null
          count_number?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          location_id?: string
          notes?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cycle_counts_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      dispensing_records: {
        Row: {
          batch_id: string
          dispensed_at: string | null
          id: string
          prescription_item_id: string | null
          quantity: number
          user_id: string | null
        }
        Insert: {
          batch_id: string
          dispensed_at?: string | null
          id?: string
          prescription_item_id?: string | null
          quantity: number
          user_id?: string | null
        }
        Update: {
          batch_id?: string
          dispensed_at?: string | null
          id?: string
          prescription_item_id?: string | null
          quantity?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dispensing_records_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispensing_records_prescription_item_id_fkey"
            columns: ["prescription_item_id"]
            isOneToOne: false
            referencedRelation: "prescription_items"
            referencedColumns: ["id"]
          },
        ]
      }
      goods_receipt_notes: {
        Row: {
          created_at: string | null
          grn_number: string
          id: string
          invoice_date: string | null
          invoice_number: string | null
          location_id: string
          notes: string | null
          purchase_order_id: string | null
          supplier_id: string
          total_amount: number | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          grn_number: string
          id?: string
          invoice_date?: string | null
          invoice_number?: string | null
          location_id: string
          notes?: string | null
          purchase_order_id?: string | null
          supplier_id: string
          total_amount?: number | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          grn_number?: string
          id?: string
          invoice_date?: string | null
          invoice_number?: string | null
          location_id?: string
          notes?: string | null
          purchase_order_id?: string | null
          supplier_id?: string
          total_amount?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goods_receipt_notes_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goods_receipt_notes_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goods_receipt_notes_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          address: string | null
          created_at: string | null
          id: string
          is_active: boolean | null
          name: string
          phone: string | null
          updated_at: string | null
        }
        Insert: {
          address?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          phone?: string | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          phone?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      medicines: {
        Row: {
          barcode: string | null
          category: string | null
          created_at: string | null
          generic_name: string | null
          id: string
          is_active: boolean | null
          manufacturer: string | null
          name: string
          reorder_level: number | null
          requires_prescription: boolean | null
          schedule_type: string | null
          unit: string | null
          updated_at: string | null
        }
        Insert: {
          barcode?: string | null
          category?: string | null
          created_at?: string | null
          generic_name?: string | null
          id?: string
          is_active?: boolean | null
          manufacturer?: string | null
          name: string
          reorder_level?: number | null
          requires_prescription?: boolean | null
          schedule_type?: string | null
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          barcode?: string | null
          category?: string | null
          created_at?: string | null
          generic_name?: string | null
          id?: string
          is_active?: boolean | null
          manufacturer?: string | null
          name?: string
          reorder_level?: number | null
          requires_prescription?: boolean | null
          schedule_type?: string | null
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      patients: {
        Row: {
          address: string | null
          allergies: string[] | null
          created_at: string | null
          date_of_birth: string | null
          email: string | null
          gender: string | null
          id: string
          loyalty_points: number | null
          medical_conditions: string[] | null
          name: string
          phone: string | null
          updated_at: string | null
        }
        Insert: {
          address?: string | null
          allergies?: string[] | null
          created_at?: string | null
          date_of_birth?: string | null
          email?: string | null
          gender?: string | null
          id?: string
          loyalty_points?: number | null
          medical_conditions?: string[] | null
          name: string
          phone?: string | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          allergies?: string[] | null
          created_at?: string | null
          date_of_birth?: string | null
          email?: string | null
          gender?: string | null
          id?: string
          loyalty_points?: number | null
          medical_conditions?: string[] | null
          name?: string
          phone?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      prescription_items: {
        Row: {
          created_at: string | null
          delivered_quantity: number | null
          dosage: string | null
          duration: string | null
          frequency: string | null
          id: string
          medicine_id: string | null
          medicine_name: string
          notes: string | null
          pending_quantity: number | null
          prescribed_quantity: number
          prescription_id: string
          refill_date: string | null
          status_flags: string[] | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          delivered_quantity?: number | null
          dosage?: string | null
          duration?: string | null
          frequency?: string | null
          id?: string
          medicine_id?: string | null
          medicine_name: string
          notes?: string | null
          pending_quantity?: number | null
          prescribed_quantity: number
          prescription_id: string
          refill_date?: string | null
          status_flags?: string[] | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          delivered_quantity?: number | null
          dosage?: string | null
          duration?: string | null
          frequency?: string | null
          id?: string
          medicine_id?: string | null
          medicine_name?: string
          notes?: string | null
          pending_quantity?: number | null
          prescribed_quantity?: number
          prescription_id?: string
          refill_date?: string | null
          status_flags?: string[] | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prescription_items_medicine_id_fkey"
            columns: ["medicine_id"]
            isOneToOne: false
            referencedRelation: "medicines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescription_items_prescription_id_fkey"
            columns: ["prescription_id"]
            isOneToOne: false
            referencedRelation: "prescriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      prescriptions: {
        Row: {
          created_at: string | null
          doctor_name: string | null
          doctor_phone: string | null
          id: string
          image_url: string | null
          location_id: string | null
          ocr_raw_text: string | null
          patient_id: string | null
          prescription_date: string | null
          prescription_number: string | null
          status: string | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          doctor_name?: string | null
          doctor_phone?: string | null
          id?: string
          image_url?: string | null
          location_id?: string | null
          ocr_raw_text?: string | null
          patient_id?: string | null
          prescription_date?: string | null
          prescription_number?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          doctor_name?: string | null
          doctor_phone?: string | null
          id?: string
          image_url?: string | null
          location_id?: string | null
          ocr_raw_text?: string | null
          patient_id?: string | null
          prescription_date?: string | null
          prescription_number?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prescriptions_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string | null
          display_name: string | null
          id: string
          phone: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string | null
          display_name?: string | null
          id?: string
          phone?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string | null
          display_name?: string | null
          id?: string
          phone?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      purchase_order_items: {
        Row: {
          created_at: string | null
          id: string
          medicine_id: string
          purchase_order_id: string
          quantity_ordered: number
          quantity_received: number | null
          unit_price: number | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          medicine_id: string
          purchase_order_id: string
          quantity_ordered: number
          quantity_received?: number | null
          unit_price?: number | null
        }
        Update: {
          created_at?: string | null
          id?: string
          medicine_id?: string
          purchase_order_id?: string
          quantity_ordered?: number
          quantity_received?: number | null
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_medicine_id_fkey"
            columns: ["medicine_id"]
            isOneToOne: false
            referencedRelation: "medicines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          created_at: string | null
          expected_date: string | null
          id: string
          location_id: string
          notes: string | null
          po_number: string | null
          status: string | null
          supplier_id: string
          total_amount: number | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          expected_date?: string | null
          id?: string
          location_id: string
          notes?: string | null
          po_number?: string | null
          status?: string | null
          supplier_id: string
          total_amount?: number | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          expected_date?: string | null
          id?: string
          location_id?: string
          notes?: string | null
          po_number?: string | null
          status?: string | null
          supplier_id?: string
          total_amount?: number | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_items: {
        Row: {
          batch_id: string | null
          batch_number: string | null
          created_at: string | null
          discount_percent: number | null
          expiry_date: string | null
          id: string
          line_total: number
          medicine_id: string | null
          medicine_name: string
          quantity: number
          sale_id: string
          unit_price: number
        }
        Insert: {
          batch_id?: string | null
          batch_number?: string | null
          created_at?: string | null
          discount_percent?: number | null
          expiry_date?: string | null
          id?: string
          line_total: number
          medicine_id?: string | null
          medicine_name: string
          quantity: number
          sale_id: string
          unit_price: number
        }
        Update: {
          batch_id?: string | null
          batch_number?: string | null
          created_at?: string | null
          discount_percent?: number | null
          expiry_date?: string | null
          id?: string
          line_total?: number
          medicine_id?: string | null
          medicine_name?: string
          quantity?: number
          sale_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_medicine_id_fkey"
            columns: ["medicine_id"]
            isOneToOne: false
            referencedRelation: "medicines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          amount_received: number | null
          change_amount: number | null
          created_at: string | null
          customer_name: string | null
          discount_amount: number
          discount_type: string | null
          discount_value: number | null
          grand_total: number
          id: string
          invoice_number: string
          location_id: string | null
          patient_id: string | null
          payment_method: string
          status: string
          subtotal: number
          tax_amount: number
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          amount_received?: number | null
          change_amount?: number | null
          created_at?: string | null
          customer_name?: string | null
          discount_amount?: number
          discount_type?: string | null
          discount_value?: number | null
          grand_total?: number
          id?: string
          invoice_number?: string
          location_id?: string | null
          patient_id?: string | null
          payment_method: string
          status?: string
          subtotal?: number
          tax_amount?: number
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          amount_received?: number | null
          change_amount?: number | null
          created_at?: string | null
          customer_name?: string | null
          discount_amount?: number
          discount_type?: string | null
          discount_value?: number | null
          grand_total?: number
          id?: string
          invoice_number?: string
          location_id?: string | null
          patient_id?: string | null
          payment_method?: string
          status?: string
          subtotal?: number
          tax_amount?: number
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          batch_id: string
          created_at: string | null
          id: string
          location_id: string
          movement_type: Database["public"]["Enums"]["movement_type"]
          notes: string | null
          quantity: number
          reference_number: string | null
          transfer_batch_id: string | null
          transfer_to_location_id: string | null
          user_id: string | null
        }
        Insert: {
          batch_id: string
          created_at?: string | null
          id?: string
          location_id: string
          movement_type: Database["public"]["Enums"]["movement_type"]
          notes?: string | null
          quantity: number
          reference_number?: string | null
          transfer_batch_id?: string | null
          transfer_to_location_id?: string | null
          user_id?: string | null
        }
        Update: {
          batch_id?: string
          created_at?: string | null
          id?: string
          location_id?: string
          movement_type?: Database["public"]["Enums"]["movement_type"]
          notes?: string | null
          quantity?: number
          reference_number?: string | null
          transfer_batch_id?: string | null
          transfer_to_location_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_transfer_batch_id_fkey"
            columns: ["transfer_batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_transfer_to_location_id_fkey"
            columns: ["transfer_to_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_return_items: {
        Row: {
          batch_id: string
          created_at: string | null
          id: string
          quantity: number
          reason: string | null
          return_id: string
        }
        Insert: {
          batch_id: string
          created_at?: string | null
          id?: string
          quantity: number
          reason?: string | null
          return_id: string
        }
        Update: {
          batch_id?: string
          created_at?: string | null
          id?: string
          quantity?: number
          reason?: string | null
          return_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_return_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_return_items_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "supplier_returns"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_returns: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          location_id: string
          notes: string | null
          reason: string
          return_date: string
          return_number: string
          status: string
          supplier_id: string
          total_amount: number | null
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          location_id: string
          notes?: string | null
          reason: string
          return_date?: string
          return_number: string
          status?: string
          supplier_id: string
          total_amount?: number | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          location_id?: string
          notes?: string | null
          reason?: string
          return_date?: string
          return_number?: string
          status?: string
          supplier_id?: string
          total_amount?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_returns_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_returns_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          contact_person: string | null
          created_at: string | null
          email: string | null
          gst_number: string | null
          id: string
          is_active: boolean | null
          lead_time_days: number | null
          name: string
          payment_terms: string | null
          phone: string | null
          updated_at: string | null
        }
        Insert: {
          address?: string | null
          contact_person?: string | null
          created_at?: string | null
          email?: string | null
          gst_number?: string | null
          id?: string
          is_active?: boolean | null
          lead_time_days?: number | null
          name: string
          payment_terms?: string | null
          phone?: string | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          contact_person?: string | null
          created_at?: string | null
          email?: string | null
          gst_number?: string | null
          id?: string
          is_active?: boolean | null
          lead_time_days?: number | null
          name?: string
          payment_terms?: string | null
          phone?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      generate_cycle_count_number: { Args: never; Returns: string }
      generate_grn_number: { Args: never; Returns: string }
      generate_invoice_number: { Args: never; Returns: string }
      generate_po_number: { Args: never; Returns: string }
      generate_prescription_number: { Args: never; Returns: string }
      generate_return_number: { Args: never; Returns: string }
      generate_transfer_number: { Args: never; Returns: string }
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "pharmacist" | "cashier"
      movement_type:
        | "purchase_in"
        | "dispense_out"
        | "adjustment_positive"
        | "adjustment_negative"
        | "transfer_in"
        | "transfer_out"
        | "return_to_supplier"
        | "damage_wastage"
        | "opening_stock"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "pharmacist", "cashier"],
      movement_type: [
        "purchase_in",
        "dispense_out",
        "adjustment_positive",
        "adjustment_negative",
        "transfer_in",
        "transfer_out",
        "return_to_supplier",
        "damage_wastage",
        "opening_stock",
      ],
    },
  },
} as const
