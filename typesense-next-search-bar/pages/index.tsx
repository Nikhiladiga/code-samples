import { InstantSearch } from "react-instantsearch";
import { Inter } from "next/font/google";
import { typesenseInstantSearchAdapter } from "../lib/instantSearchAdapter";
import { SearchBar } from "../components/SearchBar";
import { BookList } from "../components/BookList";
import Head from "next/head";
import Heading from "../components/Heading";

const inter = Inter({ subsets: ["latin"] });

export default function Home() {
  return (
    <div className={inter.className}>
      <Head>
        <title>Next.js Search Bar</title>
        <link rel="icon" type="image/png" href="/favicon.png" />
        <meta
          name="description"
          content="Search through our collection of books"
        />
      </Head>

      <InstantSearch
        searchClient={typesenseInstantSearchAdapter.searchClient}
        indexName={process.env.NEXT_PUBLIC_TYPESENSE_INDEX || "books"}
      >
        <Heading />
        <SearchBar />
        <BookList />
      </InstantSearch>
    </div>
  );
}
