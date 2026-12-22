import SwiftUI

struct ContentView: View {
    @StateObject private var viewModel = SearchViewModel()

    private let columns = [
        GridItem(.flexible(), spacing: 12),
        GridItem(.flexible(), spacing: 12)
    ]

    private let border = Color(red: 229/255, green: 231/255, blue: 235/255)
    private let secondaryText = Color(red: 75/255, green: 85/255, blue: 99/255)

    var body: some View {
        ZStack {
            Color(red: 249/255, green: 250/255, blue: 251/255)
                .ignoresSafeArea()

            VStack(spacing: 0) {
                // Header
                VStack(spacing: 16) {
                    Text("Swift Search Bar")
                        .font(.system(size: 28, weight: .bold))
                        .foregroundStyle(Color(red: 17/255, green: 24/255, blue: 39/255))
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)

                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text("powered by")
                            .foregroundStyle(secondaryText)
                            .font(.system(size: 14))
                        Text("typesense")
                            .foregroundStyle(Color(red: 229/255, green: 66/255, blue: 109/255))
                            .font(.system(size: 14, weight: .bold))
                        Text("&")
                            .foregroundStyle(secondaryText)
                            .font(.system(size: 14))
                        Image(systemName: "swift")
                            .foregroundStyle(Color(red: 240/255, green: 81/255, blue: 56/255))
                            .font(.system(size: 14))
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 6)
                    .background(Color.white)
                    .clipShape(Capsule())
                    .overlay(
                        Capsule()
                            .stroke(border, lineWidth: 1)
                    )
                }
                .padding(.horizontal, 20)
                .padding(.top, 32)

                // Search Bar
                HStack {
                    Image(systemName: "magnifyingglass")
                        .foregroundStyle(secondaryText)

                    TextField("Search books...", text: $viewModel.searchText)
                        .foregroundStyle(Color(red: 17/255, green: 24/255, blue: 39/255))
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 14)
                .background(Color.white)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(border, lineWidth: 1)
                )
                .padding(.horizontal, 20)
                .padding(.top, 24)
                .padding(.bottom, 16)

                if viewModel.isSearching && viewModel.results.isEmpty {
                    ProgressView()
                        .padding()
                    Spacer()
                } else if viewModel.results.isEmpty && !viewModel.searchText.isEmpty {
                    Text("No results found")
                        .foregroundStyle(secondaryText)
                        .padding()
                    Spacer()
                } else {
                    ScrollView {
                        LazyVGrid(columns: columns, spacing: 12) {
                            ForEach(viewModel.results) { book in
                                BookCardView(book: book)
                            }
                        }
                        .padding(.horizontal, 18)
                        .padding(.bottom, 16)
                    }
                }
            }
        }
        .preferredColorScheme(.light)
        .onAppear {
            if viewModel.results.isEmpty && viewModel.searchText.isEmpty {
                viewModel.triggerSearch()
            }
        }
    }
}

#Preview {
    ContentView()
}
