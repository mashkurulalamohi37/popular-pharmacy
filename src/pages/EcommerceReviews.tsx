import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { Loader2, Check, X, Star } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format } from "date-fns";
import { Skeleton } from "@/components/ui/skeleton";

export default function EcommerceReviews() {
  const queryClient = useQueryClient();
  const [approvalFilter, setApprovalFilter] = useState<string>("all");

  // Fetch reviews
  const { data: reviews = [], isLoading, error } = useQuery({
    queryKey: ["ecommerce-reviews", approvalFilter],
    queryFn: async () => {
      try {
        const result = await apiClient.getEcommerceReviews({
          is_approved: approvalFilter === "all" ? undefined : approvalFilter === "true",
        }) || [];
        console.log("Fetched reviews:", result);
        return result;
      } catch (err: any) {
        console.error("Error fetching reviews:", err);
        toast.error(err.message || "Failed to load reviews");
        return [];
      }
    },
    retry: 1,
  });

  const updateReviewMutation = useMutation({
    mutationFn: ({ id, isApproved }: { id: string; isApproved: boolean }) =>
      apiClient.updateProductReview(id, { is_approved: isApproved }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ecommerce-reviews"] });
      toast.success("Review updated successfully");
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to update review");
    },
  });

  const handleApprove = (reviewId: string) => {
    updateReviewMutation.mutate({ id: reviewId, isApproved: true });
  };

  const handleReject = (reviewId: string) => {
    updateReviewMutation.mutate({ id: reviewId, isApproved: false });
  };

  return (
    <MainLayout>
      <div className="container mx-auto p-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Review Moderation</h1>
          <p className="text-muted-foreground mt-2">
            Approve or reject customer product reviews
          </p>
        </div>

        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <div>
                <CardTitle>Product Reviews</CardTitle>
                <CardDescription>
                  {reviews.length} review{reviews.length !== 1 ? "s" : ""} found
                </CardDescription>
              </div>
              <Select value={approvalFilter} onValueChange={setApprovalFilter}>
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Reviews</SelectItem>
                  <SelectItem value="true">Approved</SelectItem>
                  <SelectItem value="false">Pending</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead>Rating</TableHead>
                    <TableHead>Review</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reviews.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                        No reviews found
                      </TableCell>
                    </TableRow>
                  ) : (
                    reviews.map((review: any) => (
                      <TableRow key={review.id}>
                        <TableCell>{review.customer_name || "Anonymous"}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`h-4 w-4 ${
                                  star <= review.rating
                                    ? "fill-yellow-400 text-yellow-400"
                                    : "text-gray-300"
                                }`}
                              />
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="max-w-md">
                            <p className="text-sm">{review.review_text || "No comment"}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={review.is_approved ? "default" : "secondary"}>
                            {review.is_approved ? "Approved" : "Pending"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {format(new Date(review.created_at), "MMM dd, yyyy")}
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-2">
                            {!review.is_approved && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleApprove(review.id)}
                                disabled={updateReviewMutation.isPending}
                              >
                                <Check className="h-4 w-4 text-green-600" />
                              </Button>
                            )}
                            {review.is_approved && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleReject(review.id)}
                                disabled={updateReviewMutation.isPending}
                              >
                                <X className="h-4 w-4 text-red-600" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
