package org.typesense.full_text_search.repository;

import java.time.Instant;
import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.typesense.full_text_search.model.Book;

public interface BookRepository extends JpaRepository<Book, Long> {

    List<Book> findByIdGreaterThanOrderByIdAsc(Long lastId, Pageable pageable);

    List<Book> findByUpdatedAtAfterAndIdGreaterThanOrderByIdAsc(
            Instant since, Long lastId, Pageable pageable);

    @Query(value = "SELECT * FROM books WHERE deleted_at > :since",
            nativeQuery = true)
    List<Book> findDeletedBooksSince(@Param("since") Instant since);
}
