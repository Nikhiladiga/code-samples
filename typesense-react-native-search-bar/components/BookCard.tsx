import React from "react";
import { View, Image, Text, StyleSheet, Dimensions } from "react-native";
import { Book } from "../types/Book";

export const BookCard = ({ book }: { book: Book }) => {
  const value = book.average_rating ?? 0;
  const rating = Number.isFinite(value) ? Math.min(5, Math.max(0, value)) : 0;
  const count = book.ratings_count ?? 0;

  return (
    <View key={book.id} style={styles.card}>
      <Image
        source={{ uri: book.image_url }}
        style={styles.bookImage}
        resizeMode="cover"
      />
      <View style={styles.cardContent}>
        <Text style={styles.title} numberOfLines={3}>
          {book.title}
        </Text>
        <Text style={styles.authors} numberOfLines={1}>
          {book.authors.map((author) => author.trim()).join(", ")}
        </Text>
        <Text style={styles.year}>{book.publication_year}</Text>
        <View style={styles.ratingContainer}>
          <Text style={styles.stars}>
            {"★".repeat(Math.round(rating))}
          </Text>
          <Text style={styles.ratingText}>
            {rating.toFixed(1)} (
            {count.toLocaleString("en-US")} ratings)
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    margin: 8,
    width: Dimensions.get("window").width / 2 - 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  bookImage: {
    width: "100%",
    aspectRatio: 2 / 3,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  cardContent: {
    flex: 1,
    padding: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#111827",
    marginBottom: 4,
  },
  authors: {
    fontSize: 14,
    color: "#4b5563",
    marginBottom: 4,
  },
  year: {
    fontSize: 12,
    color: "#6b7280",
  },
  ratingContainer: {
    marginTop: "auto",
    paddingTop: 8,
  },
  stars: {
    fontSize: 14,
    color: "#f59e0b",
  },
  ratingText: {
    fontSize: 12,
    color: "#4b5563",
    marginTop: 2,
  },
});
