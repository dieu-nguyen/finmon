export type PatternVi = {
  name: string;
  shape: string;
  reading: string;
  meaning: string;
  trend: string;
  when: string;
};

export const PATTERN_VI: Record<string, PatternVi> = {
  double_bottom: {
    name: "Hai đáy",
    shape: "Hai đáy gần cùng một mức giá, có một nhịp hồi ở giữa.",
    reading:
      "Đường cổ là đỉnh giữa hai đáy. Đang hình thành nghĩa là cả hai đáy đã có và giá chưa đóng cửa vượt đỉnh đó. Đóng cửa vượt đường cổ nghĩa là nến đã kết thúc phía trên đường đó.",
    meaning:
      "Hai đáy là hình chữ W. Giá giảm về một đáy, hồi lên, rồi quay lại gần cùng mức đáy đó và giữ được. Đỉnh giữa hai đáy là đường cổ.",
    trend:
      "Mẫu này đi sau một nhịp giảm. Đây là mẫu đảo chiều: đà giảm đã chậm lại, và một lần đóng cửa trên đường cổ là dấu hiệu xu hướng tăng có thể bắt đầu. Khi đáy thứ hai đã có mà giá vẫn dưới đường cổ, mẫu này chưa báo lần đảo chiều đó.",
    when:
      "Dùng sau một nhịp giảm rõ, khi hai đáy nằm gần nhau và nhịp hồi ở giữa nhìn thấy được. Chỉ coi là xác nhận sau khi giá đóng cửa vượt đường cổ. Đáy thứ hai thủng sâu dưới đáy thứ nhất thì không phải mẫu này. Ứng dụng này khớp hai đáy trong biên 3%.",
  },
  double_top: {
    name: "Hai đỉnh",
    shape: "Hai đỉnh gần cùng một mức giá, có một nhịp giảm ở giữa.",
    reading:
      "Đường cổ là đáy giữa hai đỉnh. Đang hình thành nghĩa là cả hai đỉnh đã có và giá chưa đóng cửa thủng đáy đó. Đóng cửa vượt đường cổ nghĩa là nến đã kết thúc phía dưới đường đó.",
    meaning:
      "Hai đỉnh là hình chữ M. Giá tăng lên một đỉnh, giảm xuống, rồi quay lại gần cùng mức đỉnh đó và không vượt được. Đáy giữa hai đỉnh là đường cổ.",
    trend:
      "Mẫu này đi sau một nhịp tăng. Đây là mẫu đảo chiều: đà tăng đã chậm lại, và một lần đóng cửa dưới đường cổ là dấu hiệu xu hướng giảm có thể bắt đầu.",
    when:
      "Dùng sau một nhịp tăng rõ, khi hai đỉnh nằm gần nhau và nhịp giảm ở giữa nhìn thấy được. Chỉ coi là xác nhận sau khi giá đóng cửa thủng đường cổ. Ứng dụng này khớp hai đỉnh trong biên 3%.",
  },
  head_and_shoulders: {
    name: "Vai đầu vai",
    shape: "Ba đỉnh. Đỉnh giữa cao hơn rõ, hai vai gần cùng mức giá.",
    reading:
      "Đường cổ nối hai đáy giữa vai và đầu. Đang hình thành nghĩa là vai phải đã có và giá chưa đóng cửa thủng đường đó. Đóng cửa vượt đường cổ nghĩa là nến đã kết thúc phía dưới đường đó.",
    meaning:
      "Vai đầu vai có ba đỉnh. Đỉnh giữa, tức cái đầu, cao hơn rõ hai vai. Đường cổ chạy qua hai đáy ở giữa.",
    trend:
      "Mẫu này đi sau một nhịp tăng. Đây là mẫu đảo chiều. Một lần đóng cửa dưới đường cổ là dấu hiệu xu hướng giảm có thể bắt đầu.",
    when:
      "Dùng sau một nhịp tăng, khi đầu cao hơn vai cao ít nhất 3% và hai vai nằm trong biên 3%. Chỉ coi là xác nhận sau khi giá đóng cửa thủng đường cổ.",
  },
  inverse_head_and_shoulders: {
    name: "Vai đầu vai ngược",
    shape: "Ba đáy. Đáy giữa thấp hơn rõ, hai vai gần cùng mức giá.",
    reading:
      "Đường cổ nối hai đỉnh giữa vai và đầu. Đang hình thành nghĩa là vai phải đã có và giá chưa đóng cửa vượt đường đó. Đóng cửa vượt đường cổ nghĩa là nến đã kết thúc phía trên đường đó.",
    meaning:
      "Vai đầu vai ngược có ba đáy. Đáy giữa, tức cái đầu, thấp hơn rõ hai vai. Đường cổ chạy qua hai đỉnh ở giữa.",
    trend:
      "Mẫu này đi sau một nhịp giảm. Đây là mẫu đảo chiều. Một lần đóng cửa trên đường cổ là dấu hiệu xu hướng tăng có thể bắt đầu.",
    when:
      "Dùng sau một nhịp giảm, khi đầu thấp hơn vai thấp ít nhất 3% và hai vai nằm trong biên 3%. Chỉ coi là xác nhận sau khi giá đóng cửa vượt đường cổ.",
  },
  triple_top: {
    name: "Ba đỉnh",
    shape: "Ba đỉnh gần cùng một mức giá, có hai nhịp giảm ở giữa.",
    reading:
      "Đường cổ chạy qua hai đáy. Đang hình thành nghĩa là đỉnh thứ ba đã có và giá chưa đóng cửa thủng đường đó. Đóng cửa vượt đường cổ nghĩa là nến đã kết thúc phía dưới đường đó.",
    meaning:
      "Ba đỉnh có ba mức cao gần bằng nhau, với hai nhịp giảm ở giữa. Đường cổ chạy qua hai đáy đó.",
    trend:
      "Mẫu này đi sau một nhịp tăng. Đây là mẫu đảo chiều: giá thử cùng một vùng cản ba lần và không vượt được. Đóng cửa dưới đường cổ là dấu hiệu xu hướng giảm có thể bắt đầu.",
    when:
      "Dùng sau một nhịp tăng, khi ba đỉnh nằm gần nhau và cả hai nhịp giảm đều thấy được. Chỉ coi là xác nhận sau khi giá đóng cửa thủng đường cổ. Ứng dụng này khớp các đỉnh trong biên 3%.",
  },
  triple_bottom: {
    name: "Ba đáy",
    shape: "Ba đáy gần cùng một mức giá, có hai nhịp hồi ở giữa.",
    reading:
      "Đường cổ chạy qua hai đỉnh. Đang hình thành nghĩa là đáy thứ ba đã có và giá chưa đóng cửa vượt đường đó. Đóng cửa vượt đường cổ nghĩa là nến đã kết thúc phía trên đường đó.",
    meaning:
      "Ba đáy có ba mức thấp gần bằng nhau, với hai nhịp hồi ở giữa. Đường cổ chạy qua hai đỉnh đó.",
    trend:
      "Mẫu này đi sau một nhịp giảm. Đây là mẫu đảo chiều: giá thử cùng một vùng hỗ trợ ba lần và giữ được. Đóng cửa trên đường cổ là dấu hiệu xu hướng tăng có thể bắt đầu.",
    when:
      "Dùng sau một nhịp giảm, khi ba đáy nằm gần nhau và cả hai nhịp hồi đều thấy được. Chỉ coi là xác nhận sau khi giá đóng cửa vượt đường cổ. Ứng dụng này khớp các đáy trong biên 3%.",
  },
  bull_flag: {
    name: "Cờ tăng",
    shape: "Một nhịp tăng mạnh, rồi một nhịp trôi xuống ngắn trong kênh hẹp.",
    reading:
      "Cán cờ là nhịp tăng mạnh. Lá cờ là nhịp trôi sau đó. Đang hình thành nghĩa là giá vẫn nằm trong kênh. Đóng cửa vượt đỉnh kênh nghĩa là nến đã kết thúc phía trên nhịp trôi. Mẫu này không có đường cổ nằm ngang.",
    meaning:
      "Cờ tăng gồm một nhịp tăng mạnh, gọi là cán cờ, rồi một nhịp trôi xuống ngắn trong kênh hẹp, gọi là lá cờ.",
    trend:
      "Đây là mẫu tiếp diễn nhịp tăng. Nhịp trôi là một khoảng nghỉ. Đóng cửa vượt đỉnh kênh là dấu hiệu nhịp tăng có thể tiếp tục.",
    when:
      "Dùng sau một cán cờ ít nhất 8%, khi nhịp trôi lấy lại không quá một nửa cán cờ và hai cạnh cờ gần song song. Chỉ coi là xác nhận sau khi giá đóng cửa vượt đỉnh kênh.",
  },
  bear_flag: {
    name: "Cờ giảm",
    shape: "Một nhịp giảm mạnh, rồi một nhịp trôi lên ngắn trong kênh hẹp.",
    reading:
      "Cán cờ là nhịp giảm mạnh. Lá cờ là nhịp trôi sau đó. Đang hình thành nghĩa là giá vẫn nằm trong kênh. Đóng cửa thủng đáy kênh nghĩa là nến đã kết thúc phía dưới nhịp trôi.",
    meaning:
      "Cờ giảm gồm một nhịp giảm mạnh, gọi là cán cờ, rồi một nhịp trôi lên ngắn trong kênh hẹp, gọi là lá cờ.",
    trend:
      "Đây là mẫu tiếp diễn nhịp giảm. Nhịp trôi là một khoảng nghỉ. Đóng cửa thủng đáy kênh là dấu hiệu nhịp giảm có thể tiếp tục.",
    when:
      "Dùng sau một cán cờ ít nhất 8%, khi nhịp trôi lấy lại không quá một nửa cán cờ và hai cạnh cờ gần song song. Chỉ coi là xác nhận sau khi giá đóng cửa thủng đáy kênh.",
  },
  bull_pennant: {
    name: "Cờ đuôi nheo tăng",
    shape: "Một nhịp tăng mạnh, rồi một tam giác ngắn với đỉnh thấp dần và đáy cao dần.",
    reading:
      "Cán cờ là nhịp tăng mạnh. Đuôi nheo là tam giác nhỏ sau đó. Đang hình thành nghĩa là giá vẫn nằm giữa hai đường hội tụ. Đóng cửa vượt đường trên nghĩa là nến đã kết thúc phía trên đuôi nheo.",
    meaning:
      "Cờ đuôi nheo tăng là một nhịp tăng mạnh, rồi một tam giác ngắn có đỉnh thấp dần và đáy cao dần.",
    trend:
      "Đây là mẫu tiếp diễn nhịp tăng. Tam giác nhỏ là một khoảng nghỉ. Đóng cửa vượt đường trên là dấu hiệu nhịp tăng có thể tiếp tục.",
    when:
      "Dùng sau một cán cờ ít nhất 8%, khi khoảng nghỉ thu hẹp và lấy lại không quá một nửa cán cờ. Chỉ coi là xác nhận sau khi giá đóng cửa vượt đường trên.",
  },
  bear_pennant: {
    name: "Cờ đuôi nheo giảm",
    shape: "Một nhịp giảm mạnh, rồi một tam giác ngắn với đỉnh thấp dần và đáy cao dần.",
    reading:
      "Cán cờ là nhịp giảm mạnh. Đuôi nheo là tam giác nhỏ sau đó. Đang hình thành nghĩa là giá vẫn nằm giữa hai đường hội tụ. Đóng cửa thủng đường dưới nghĩa là nến đã kết thúc phía dưới đuôi nheo.",
    meaning:
      "Cờ đuôi nheo giảm là một nhịp giảm mạnh, rồi một tam giác ngắn có đỉnh thấp dần và đáy cao dần.",
    trend:
      "Đây là mẫu tiếp diễn nhịp giảm. Tam giác nhỏ là một khoảng nghỉ. Đóng cửa thủng đường dưới là dấu hiệu nhịp giảm có thể tiếp tục.",
    when:
      "Dùng sau một cán cờ ít nhất 8%, khi khoảng nghỉ thu hẹp và lấy lại không quá một nửa cán cờ. Chỉ coi là xác nhận sau khi giá đóng cửa thủng đường dưới.",
  },
  ascending_triangle: {
    name: "Tam giác tăng",
    shape: "Các đỉnh dừng gần một mức giá, các đáy cao dần về phía mức đó.",
    reading:
      "Các đỉnh nằm ngang là đường cần theo dõi. Đang hình thành nghĩa là giá vẫn nằm giữa hai đường. Đóng cửa vượt đường đó nghĩa là nến đã kết thúc phía trên các đỉnh nằm ngang.",
    meaning:
      "Tam giác tăng có các đỉnh dừng gần một mức giá và các đáy cao dần về phía mức đó. Các đỉnh nằm ngang là đường cần theo dõi.",
    trend:
      "Mẫu này thường tiếp diễn một nhịp tăng. Đóng cửa trên các đỉnh nằm ngang là dấu hiệu giá có thể thoát tam giác theo hướng lên.",
    when:
      "Dùng khi các đỉnh nằm trong biên 3% và các đáy cao lên ít nhất 3%. Chỉ coi là xác nhận sau khi giá đóng cửa vượt các đỉnh nằm ngang.",
  },
  descending_triangle: {
    name: "Tam giác giảm",
    shape: "Các đáy dừng gần một mức giá, các đỉnh thấp dần về phía mức đó.",
    reading:
      "Các đáy nằm ngang là đường cần theo dõi. Đang hình thành nghĩa là giá vẫn nằm giữa hai đường. Đóng cửa thủng đường đó nghĩa là nến đã kết thúc phía dưới các đáy nằm ngang.",
    meaning:
      "Tam giác giảm có các đáy dừng gần một mức giá và các đỉnh thấp dần về phía mức đó. Các đáy nằm ngang là đường cần theo dõi.",
    trend:
      "Mẫu này thường tiếp diễn một nhịp giảm. Đóng cửa dưới các đáy nằm ngang là dấu hiệu giá có thể thoát tam giác theo hướng xuống.",
    when:
      "Dùng khi các đáy nằm trong biên 3% và các đỉnh thấp đi ít nhất 3%. Chỉ coi là xác nhận sau khi giá đóng cửa thủng các đáy nằm ngang.",
  },
  symmetrical_triangle: {
    name: "Tam giác cân",
    shape: "Đỉnh thấp dần và đáy cao dần, nên hai đường hội tụ.",
    reading:
      "Không có một đường cổ nằm ngang. Hai đường hội tụ bao lấy mẫu. Đang hình thành nghĩa là giá vẫn nằm giữa hai đường. Đóng cửa vượt một trong hai đường nghĩa là nến đã kết thúc bên ngoài tam giác.",
    meaning:
      "Tam giác cân có đỉnh thấp dần và đáy cao dần, nên hai đường hội tụ. Không có một đường cổ nằm ngang.",
    trend:
      "Đây là một khoảng nghỉ. Giá có thể thoát theo cả hai hướng. Đóng cửa vượt một trong hai đường là dấu hiệu giá đã ra khỏi tam giác.",
    when:
      "Dùng khi cả hai cạnh dịch ít nhất 3% và biên độ thu hẹp. Chỉ coi là xác nhận sau khi giá đóng cửa ra ngoài một trong hai đường.",
  },
  cup_and_handle: {
    name: "Cốc tay cầm",
    shape: "Một nhịp giảm rồi hồi theo đường cong, sau đó một nhịp chỉnh nhỏ gần đỉnh cũ.",
    reading:
      "Miệng cốc, dọc theo đỉnh cũ, là đường cần theo dõi. Đang hình thành nghĩa là tay cầm vẫn là một nhịp chỉnh nhỏ và giá chưa đóng cửa vượt miệng cốc. Đóng cửa vượt miệng cốc nghĩa là nến đã kết thúc phía trên đường đó. Lần quét đọc 180 phiên, và cốc từ miệng này sang miệng kia dài ít nhất 90 phiên.",
    meaning:
      "Cốc tay cầm là một nhịp giảm rồi hồi theo đường cong, sau đó một nhịp chỉnh nhỏ gần đỉnh cũ. Miệng cốc là đường cần theo dõi.",
    trend:
      "Mẫu này đi sau một nhịp tăng và thường là mẫu tiếp diễn. Đóng cửa trên miệng cốc là dấu hiệu nhịp tăng có thể tiếp tục.",
    when:
      "Dùng khi cốc từ miệng này sang miệng kia dài ít nhất 90 phiên. Lần quét đọc 180 phiên. Chỉ coi là xác nhận sau khi giá đóng cửa vượt miệng cốc. Tay cầm nên là một nhịp chỉnh nhỏ, không phải một cái cốc sâu thứ hai.",
  },
  rectangle: {
    name: "Hình chữ nhật",
    shape: "Các đỉnh dừng gần một mức giá và các đáy dừng gần một mức thấp hơn.",
    reading:
      "Đỉnh và đáy của vùng giá là hai biên. Đang hình thành nghĩa là giá vẫn nằm trong hộp. Đóng cửa vượt một trong hai đường nghĩa là nến đã kết thúc bên ngoài vùng giá. Một vùng chỉ cao vài phần trăm thì quá phẳng để tính.",
    meaning:
      "Hình chữ nhật là một vùng giá: các đỉnh dừng gần một mức và các đáy dừng gần một mức thấp hơn. Đỉnh và đáy của hộp là hai biên.",
    trend:
      "Đây là một khoảng nghỉ. Giá có thể thoát theo cả hai hướng. Đóng cửa vượt một trong hai đường là dấu hiệu giá đã ra khỏi vùng.",
    when:
      "Dùng khi cả đỉnh và đáy nằm trong biên 3%, và vùng giá cao ít nhất 6%. Vùng phẳng hơn thì không tính. Chỉ coi là xác nhận sau khi giá đóng cửa ra ngoài hộp.",
  },
  rounding_bottom: {
    name: "Đáy tròn",
    shape: "Một nhịp giảm chậm theo đường cong, rồi hồi chậm, thành chữ U rộng.",
    reading:
      "Miệng bên trái của đường cong là đường cần theo dõi. Đang hình thành nghĩa là nhịp hồi chưa đóng cửa vượt miệng đó. Đóng cửa vượt miệng nghĩa là nến đã kết thúc phía trên cạnh trái của đường cong. Không có đường cổ sắc giữa hai điểm xoay.",
    meaning:
      "Đáy tròn là một nhịp giảm chậm theo đường cong, rồi hồi chậm, thành chữ U rộng. Miệng bên trái là đường cần theo dõi.",
    trend:
      "Mẫu này đi sau một nhịp giảm. Đây là mẫu đảo chiều hình thành chậm. Đóng cửa trên miệng bên trái là dấu hiệu xu hướng tăng có thể bắt đầu.",
    when:
      "Dùng khi chỗ ngoặt diễn ra từ từ, không phải một chữ V sắc. Chỉ coi là xác nhận sau khi giá đóng cửa vượt miệng bên trái.",
  },
  rounding_top: {
    name: "Đỉnh tròn",
    shape: "Một nhịp tăng chậm theo đường cong, rồi giảm chậm, thành một vòm rộng.",
    reading:
      "Miệng bên trái của vòm là đường cần theo dõi. Đang hình thành nghĩa là nhịp giảm chưa đóng cửa thủng miệng đó. Đóng cửa thủng miệng nghĩa là nến đã kết thúc phía dưới cạnh trái của vòm. Một cú tăng nhọn thì quá sắc để tính.",
    meaning:
      "Đỉnh tròn là một nhịp tăng chậm theo đường cong, rồi giảm chậm, thành một vòm rộng. Miệng bên trái là đường cần theo dõi.",
    trend:
      "Mẫu này đi sau một nhịp tăng. Đây là mẫu đảo chiều hình thành chậm. Đóng cửa dưới miệng bên trái là dấu hiệu xu hướng giảm có thể bắt đầu.",
    when:
      "Dùng khi chỗ ngoặt diễn ra từ từ. Một cú tăng nhọn thì không tính. Chỉ coi là xác nhận sau khi giá đóng cửa thủng miệng bên trái.",
  },
  falling_wedge: {
    name: "Nêm giảm",
    shape: "Đỉnh và đáy cùng thấp dần, và hai đường hội tụ.",
    reading:
      "Đường trên và đường dưới bao lấy cái nêm. Đang hình thành nghĩa là giá vẫn nằm giữa hai đường. Đóng cửa vượt đường trên nghĩa là nến đã kết thúc phía trên cái nêm.",
    meaning:
      "Nêm giảm có đỉnh và đáy cùng thấp dần, trong khi hai đường hội tụ.",
    trend:
      "Mẫu này thường đi sau một nhịp giảm và có thể đảo chiều nhịp đó. Đóng cửa trên đường trên là dấu hiệu giá có thể thoát nêm theo hướng lên.",
    when:
      "Dùng khi cả hai đường cùng giảm và biên độ thu hẹp. Chỉ coi là xác nhận sau khi giá đóng cửa vượt đường trên.",
  },
  rising_wedge: {
    name: "Nêm tăng",
    shape: "Đỉnh và đáy cùng cao dần, và hai đường hội tụ.",
    reading:
      "Đường trên và đường dưới bao lấy cái nêm. Đang hình thành nghĩa là giá vẫn nằm giữa hai đường. Đóng cửa thủng đường dưới nghĩa là nến đã kết thúc phía dưới cái nêm.",
    meaning:
      "Nêm tăng có đỉnh và đáy cùng cao dần, trong khi hai đường hội tụ.",
    trend:
      "Mẫu này thường đi sau một nhịp tăng và có thể đảo chiều nhịp đó. Đóng cửa dưới đường dưới là dấu hiệu giá có thể thoát nêm theo hướng xuống.",
    when:
      "Dùng khi cả hai đường cùng tăng và biên độ thu hẹp. Chỉ coi là xác nhận sau khi giá đóng cửa thủng đường dưới.",
  },
  broadening: {
    name: "Mở rộng",
    shape: "Đỉnh cao dần và đáy thấp dần, nên biên độ rộng ra. Hình loa.",
    reading:
      "Đường trên và đường dưới tách xa nhau. Đang hình thành nghĩa là giá vẫn nằm giữa hai đường. Đóng cửa vượt một trong hai đường nghĩa là nến đã kết thúc bên ngoài hình loa. Đỉnh cao dần mà đáy nằm ngang thì không phải mẫu này.",
    meaning:
      "Mẫu mở rộng, hay hình loa, có đỉnh cao dần và đáy thấp dần, nên biên độ rộng ra.",
    trend:
      "Đây là một vùng giá không ổn định. Đóng cửa vượt một trong hai đường là dấu hiệu giá đã ra khỏi hình loa.",
    when:
      "Dùng khi biên độ rộng ra ít nhất 125% so với lúc bắt đầu. Chỉ coi là xác nhận sau khi giá đóng cửa ra ngoài một trong hai đường.",
  },
  ascending_channel: {
    name: "Kênh tăng",
    shape: "Đỉnh và đáy cùng cao dần, hai đường gần song song.",
    reading:
      "Đường trên và đường dưới bao lấy kênh. Đang hình thành nghĩa là giá vẫn nằm trong kênh. Đóng cửa vượt đường trên nghĩa là nến đã kết thúc phía trên kênh. Khi hai đường hội tụ, mẫu đó là nêm tăng.",
    meaning:
      "Kênh tăng có đỉnh và đáy cùng cao dần, hai đường gần song song.",
    trend:
      "Mẫu này đi sau một nhịp tăng. Giá đang leo trong kênh. Đóng cửa trên đường trên là dấu hiệu nhịp tăng có thể kéo dài.",
    when:
      "Dùng khi cả hai đường cùng tăng và gần song song. Khi hai đường hội tụ, mẫu đó là nêm tăng. Ứng dụng này coi đóng cửa vượt đường trên là đã xác nhận.",
  },
  descending_channel: {
    name: "Kênh giảm",
    shape: "Đỉnh và đáy cùng thấp dần, hai đường gần song song.",
    reading:
      "Đường trên và đường dưới bao lấy kênh. Đang hình thành nghĩa là giá vẫn nằm trong kênh. Đóng cửa thủng đường dưới nghĩa là nến đã kết thúc phía dưới kênh. Khi hai đường hội tụ, mẫu đó là nêm giảm.",
    meaning:
      "Kênh giảm có đỉnh và đáy cùng thấp dần, hai đường gần song song.",
    trend:
      "Mẫu này đi sau một nhịp giảm. Giá đang giảm trong kênh. Đóng cửa dưới đường dưới là dấu hiệu nhịp giảm có thể kéo dài.",
    when:
      "Dùng khi cả hai đường cùng giảm và gần song song. Khi hai đường hội tụ, mẫu đó là nêm giảm. Ứng dụng này coi đóng cửa thủng đường dưới là đã xác nhận.",
  },
  volatility_contraction: {
    name: "Thu hẹp biến động",
    shape: "Một nhịp tăng vào vùng nền, rồi ba nhịp chỉnh. Mỗi nhịp chỉnh nông hơn nhịp trước.",
    reading:
      "Điểm pivot là đỉnh của nhịp chỉnh cuối. Đang hình thành nghĩa là các nhịp chỉnh đã có và giá chưa đóng cửa vượt đỉnh đó. Đóng cửa vượt pivot nghĩa là nến đã kết thúc phía trên đỉnh đó.",
    meaning:
      "Thu hẹp biến động là một nhịp tăng vào vùng nền, rồi ba hoặc bốn nhịp chỉnh. Mỗi nhịp chỉnh nông hơn nhịp trước, đỉnh thấp dần và đáy cao dần. Pivot là đỉnh của nhịp chỉnh cuối.",
    trend:
      "Mẫu này đi sau một nhịp tăng. Đây là mẫu tiếp diễn: biên độ hẹp dần trong khi giá giữ đáy cao hơn. Đóng cửa vượt pivot là dấu hiệu nhịp tăng có thể kéo dài. Khi giá vẫn dưới đỉnh đó, lần thu hẹp chưa kết thúc.",
    when:
      "Dùng sau một nhịp tăng ít nhất 8% vào vùng nền, khi nhịp chỉnh đầu sâu 10–40%, mỗi nhịp sau sâu tối đa 75% nhịp trước, và nhịp cuối sâu tối đa 12%. Chuỗi cần ít nhất 15 phiên. Chỉ coi là xác nhận sau khi giá đóng cửa vượt đỉnh cuối.",
  },
};
