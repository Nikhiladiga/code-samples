package org.typesense.samplekotlin.presentation

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import coil.load
import java.util.Locale
import org.typesense.samplekotlin.databinding.ItemBookBinding
import org.typesense.samplekotlin.domain.model.Book

class BookAdapter : ListAdapter<Book, BookAdapter.BookViewHolder>(BookDiffCallback()) {

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): BookViewHolder {
        val binding = ItemBookBinding.inflate(LayoutInflater.from(parent.context), parent, false)
        // Two columns, minus the card's 6dp margin on each side
        val coverWidth = (parent.width - parent.paddingStart - parent.paddingEnd) / 2 -
            (12 * parent.resources.displayMetrics.density).toInt()
        // Give the cover the 2:3 shape of a book cover, so centerCrop doesn't cut it off
        binding.bookCoverImageView.layoutParams.height = coverWidth * 3 / 2
        return BookViewHolder(binding)
    }

    override fun onBindViewHolder(holder: BookViewHolder, position: Int) {
        holder.bind(getItem(position))
    }

    class BookViewHolder(private val binding: ItemBookBinding) : RecyclerView.ViewHolder(binding.root) {
        fun bind(book: Book) {
            binding.titleTextView.text = book.title
            binding.authorsTextView.text = book.authors.joinToString(", ") { it.trim() }
            binding.yearTextView.text = book.publicationYear?.toString() ?: ""

            val rating = book.averageRating?.takeIf { it.isFinite() }?.coerceIn(0.0, 5.0) ?: 0.0
            binding.starsTextView.text = "★".repeat(Math.round(rating).toInt())
            binding.ratingTextView.text = String.format(
                Locale.US, "%.1f (%,d ratings)", rating, book.ratingsCount ?: 0
            )

            binding.bookCoverImageView.load(book.imageUrl) {
                crossfade(true)
                placeholder(android.R.color.darker_gray)
                error(android.R.color.darker_gray)
            }
        }
    }

    class BookDiffCallback : DiffUtil.ItemCallback<Book>() {
        override fun areItemsTheSame(oldItem: Book, newItem: Book): Boolean = oldItem.id == newItem.id
        override fun areContentsTheSame(oldItem: Book, newItem: Book): Boolean = oldItem == newItem
    }
}
