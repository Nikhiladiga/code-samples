import React from "react";
import { StyleSheet, TextInput } from "react-native";
import { useSearchBox } from "react-instantsearch-core";

export const SearchInput = () => {
  const { query, refine } = useSearchBox();

  return (
    <TextInput
      style={styles.searchInput}
      placeholder="Search books..."
      placeholderTextColor="#9ca3af"
      value={query}
      onChangeText={refine}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
    />
  );
};

const styles = StyleSheet.create({
  searchInput: {
    backgroundColor: "#ffffff",
    color: "#111827",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 15,
    borderRadius: 8,
    marginHorizontal: 20,
    marginBottom: 20,
    marginTop: 0,
    fontSize: 16,
  },
});
