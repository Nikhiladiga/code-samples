import SwiftUI

struct BookCardView: View {
    let book: Book

    private var authors: String {
        book.authors
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .joined(separator: ", ")
    }

    private var rating: Double {
        guard let value = book.averageRating, value.isFinite else { return 0 }
        return min(5, max(0, value))
    }

    private var ratingsCount: String {
        (book.ratingsCount ?? 0).formatted(.number.locale(Locale(identifier: "en_US")))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color(red: 243/255, green: 244/255, blue: 246/255)
                .aspectRatio(2/3, contentMode: .fit)
                .overlay {
                    AsyncImage(url: URL(string: book.imageUrl)) { image in
                        image
                            .resizable()
                            .scaledToFill()
                    } placeholder: {
                        Color.clear
                    }
                }
                .clipped()

            VStack(alignment: .leading, spacing: 4) {
                Text(book.title)
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(Color(red: 17/255, green: 24/255, blue: 39/255))
                    .lineLimit(3, reservesSpace: true)

                Text(authors)
                    .font(.system(size: 12))
                    .foregroundStyle(Color(red: 75/255, green: 85/255, blue: 99/255))
                    .lineLimit(1)

                Text(String(book.publicationYear))
                    .font(.system(size: 11))
                    .foregroundStyle(Color(red: 107/255, green: 114/255, blue: 128/255))

                Text(String(repeating: "★", count: Int(rating.rounded())))
                    .font(.system(size: 14))
                    .foregroundStyle(Color(red: 245/255, green: 158/255, blue: 11/255))
                    .padding(.top, 4)

                Text("\(String(format: "%.1f", rating)) (\(ratingsCount) ratings)")
                    .font(.system(size: 12))
                    .foregroundStyle(Color(red: 75/255, green: 85/255, blue: 99/255))
                    .lineLimit(1)
            }
            .padding(12)
        }
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .shadow(color: .black.opacity(0.08), radius: 3, y: 1)
    }
}
