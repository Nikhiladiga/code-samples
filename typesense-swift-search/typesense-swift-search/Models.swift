import Foundation

nonisolated struct Book: Identifiable, Codable {
    let id: String
    let title: String
    let authors: [String]
    let publicationYear: Int
    let imageUrl: String
    let averageRating: Double?
    let ratingsCount: Int?

    enum CodingKeys: String, CodingKey {
        case id
        case title
        case authors
        case publicationYear = "publication_year"
        case imageUrl = "image_url"
        case averageRating = "average_rating"
        case ratingsCount = "ratings_count"
    }
}
